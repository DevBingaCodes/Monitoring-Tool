const fs = require("fs/promises")
const path = require("path")
const { execFile } = require("child_process")
const { promisify } = require("util")

const execFileAsync = promisify(execFile)

// Keep host-specific locations configurable while using common Debian/Ubuntu
// defaults. These values are only used for read-only monitoring operations.
const nginxBinary = process.env.NGINX_BIN || "nginx"
const systemctlBinary = process.env.SYSTEMCTL_BIN || "systemctl"
const sitesAvailableDir = process.env.NGINX_SITES_AVAILABLE_DIR || "/etc/nginx/sites-available"
const sitesEnabledDir = process.env.NGINX_SITES_ENABLED_DIR || "/etc/nginx/sites-enabled"

const commandOptions = {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 1024 * 1024
}

// Attach an HTTP status to expected service errors so controllers can
// distinguish invalid/missing sites from unexpected host inspection failures.
const createServiceError = (message, statusCode = 500) => {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

// Missing site directories are valid on hosts without the Debian-style layout;
// permission and other I/O errors should still reach the controller.
const isMissingPath = error => error.code === "ENOENT" || error.code === "ENOTDIR"

// Compare resolved paths by path segments, avoiding false matches such as
// treating /etc/nginx/sites-extra as a child of /etc/nginx/sites.
const isPathInside = (parentPath, candidatePath) => {
    const relativePath = path.relative(parentPath, candidatePath)
    return relativePath === "" || (!relativePath.startsWith(`..${path.sep}`) && relativePath !== ".." && !path.isAbsolute(relativePath))
}

// execFile passes arguments directly to the process instead of invoking a
// shell. This keeps the status commands fixed and avoids shell interpretation.
const getCommandOutput = async (command, args) => {
    const { stdout = "", stderr = "" } = await execFileAsync(command, args, commandOptions)
    return `${stdout}\n${stderr}`.trim()
}

// `nginx -v` writes its version to stderr on common Nginx builds, so collect
// both streams. A missing executable means Nginx is not installed or not in PATH.
const getNginxVersion = async () => {
    try {
        const output = await getCommandOutput(nginxBinary, ["-v"])
        const match = output.match(/nginx\/([^\s]+)/i)
        return match ? match[1] : null
    } catch (error) {
        if (error.code === "ENOENT") return null
        throw error
    }
}

// Query systemd without changing service state. A non-zero exit is expected
// when the unit is inactive or failed, so inspect systemctl's reported state.
const getServiceState = async () => {
    try {
        const { stdout = "" } = await execFileAsync(
            systemctlBinary,
            ["is-active", "nginx"],
            commandOptions
        )
        return stdout.trim() || "active"
    } catch (error) {
        // systemctl exits non-zero for normal states such as inactive or failed.
        const reportedState = `${error.stdout || ""}\n${error.stderr || ""}`.trim()
        const state = reportedState.split(/\s+/)[0]
        const knownStates = new Set([
            "active",
            "inactive",
            "failed",
            "activating",
            "deactivating",
            "reloading",
            "maintenance"
        ])
        if (knownStates.has(state)) return state

        // Missing systemctl is different from Nginx being stopped; surface it as
        // an unknown state so callers do not mistake an inspection failure.
        if (error.code === "ENOENT") return "unknown"
        if (error.killed || error.signal) return "unknown"

        return "unknown"
    }
}

// Gather version and runtime state concurrently. `running` is true only when
// systemd explicitly reports the unit as active; unknown states remain false.
const nginxStatus = async () => {
    const [version, serviceState] = await Promise.all([
        getNginxVersion(),
        getServiceState()
    ])

    return {
        installed: version !== null,
        running: serviceState === "active",
        serviceState,
        version
    }
}

// Return an empty list when a standard site directory does not exist, while
// allowing permission errors to surface instead of silently hiding them.
const readDirectoryEntries = async directoryPath => {
    try {
        return await fs.readdir(directoryPath, { withFileTypes: true })
    } catch (error) {
        if (isMissingPath(error)) return []
        throw error
    }
}

// Extract the common listener ports and host names from a site file. This is a
// lightweight config summary for the list view; the drawer still shows the
// complete file, including directives and included snippets not summarized here.
const getSiteMetadata = config => {
    const uncommentedConfig = config.replace(/#.*$/gm, "")
    const ports = new Set()
    const domains = new Set()
    const directivePattern = /\b(listen|server_name)\s+([^;]+);/g

    for (const match of uncommentedConfig.matchAll(directivePattern)) {
        const directive = match[1]
        const values = match[2].trim().split(/\s+/)

        if (directive === "server_name") {
            values.forEach(domain => domains.add(domain))
            continue
        }

        // A listen address can be `80`, `*:443`, `127.0.0.1:8080`, or
        // `[::]:443`. Unix socket listeners do not have a TCP port to show.
        const address = values[0]
        if (!address || address.startsWith("unix:")) continue

        const portMatch = address.match(/:(\d+)$/) || address.match(/^(\d+)$/)
        if (portMatch) ports.add(portMatch[1])
    }

    return {
        ports: [...ports].sort((first, second) => Number(first) - Number(second)),
        domains: [...domains]
    }
}

// Nginx's common sites-available/sites-enabled layout uses files or symlinks.
// Union both directories so enabled-only sites are visible as well.
const listSites = async () => {
    const [availableEntries, enabledEntries] = await Promise.all([
        readDirectoryEntries(sitesAvailableDir),
        readDirectoryEntries(sitesEnabledDir)
    ])

    const availableNames = new Set(
        availableEntries
            .filter(entry => entry.isFile() || entry.isSymbolicLink())
            .map(entry => entry.name)
    )
    const enabledNames = new Set(
        enabledEntries
            .filter(entry => entry.isFile() || entry.isSymbolicLink())
            .map(entry => entry.name)
    )
    const siteNames = new Set([...availableNames, ...enabledNames])

    return Promise.all(
        [...siteNames]
            .sort((first, second) => first.localeCompare(second))
            .map(async name => {
                let metadata = { ports: [], domains: [] }

                try {
                    const configPath = await resolveSiteFile(name)
                    const config = await fs.readFile(configPath, "utf8")
                    metadata = getSiteMetadata(config)
                } catch (error) {
                    // Keep an unusual or unreadable symlink visible in the site
                    // list, but do not follow it outside the configured roots.
                    if (error.statusCode !== 403 && error.statusCode !== 404) throw error
                }

                return {
                    name,
                    available: availableNames.has(name),
                    enabled: enabledNames.has(name),
                    ...metadata
                }
            })
    )
}

// Site names are used as single path components. This allowlist blocks path
// separators, traversal segments, and unexpectedly long names before I/O.
const validateSiteName = name => {
    // Site names map to one direct child of an Nginx sites directory. Reject
    // path separators and dot segments to prevent path traversal.
    if (typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name)) {
        throw createServiceError("Invalid Nginx site name.", 400)
    }
}

// Prefer the canonical available-site file, then fall back to the enabled
// entry. Resolve symlinks and ensure their targets remain inside one of the
// configured site directories before reading any configuration text.
const resolveSiteFile = async name => {
    validateSiteName(name)

    const candidates = [
        path.join(sitesAvailableDir, name),
        path.join(sitesEnabledDir, name)
    ]

    for (const candidate of candidates) {
        try {
            const resolvedPath = await fs.realpath(candidate)
            const [availableRoot, enabledRoot] = await Promise.all([
                fs.realpath(sitesAvailableDir).catch(() => null),
                fs.realpath(sitesEnabledDir).catch(() => null)
            ])
            const allowedRoots = [availableRoot, enabledRoot].filter(Boolean)
            const isAllowedPath = allowedRoots.some(root => isPathInside(root, resolvedPath))

            if (!isAllowedPath) {
                throw createServiceError("Nginx site points outside the configured site directories.", 403)
            }

            const fileStats = await fs.stat(resolvedPath)
            if (!fileStats.isFile()) {
                throw createServiceError("Nginx site configuration is not a regular file.", 400)
            }

            return resolvedPath
        } catch (error) {
            if (error.statusCode) throw error
            if (!isMissingPath(error)) throw error
        }
    }

    throw createServiceError("Nginx site was not found.", 404)
}

// Return the selected site's config and whether its name appears in each
// directory. The config is read-only here; this service never applies changes.
const siteDetails = async name => {
    const configPath = await resolveSiteFile(name)
    const [config, enabledEntries, availableEntries] = await Promise.all([
        fs.readFile(configPath, "utf8"),
        readDirectoryEntries(sitesEnabledDir),
        readDirectoryEntries(sitesAvailableDir)
    ])

    return {
        name,
        available: availableEntries.some(entry => entry.name === name),
        enabled: enabledEntries.some(entry => entry.name === name),
        configPath,
        config
    }
}

module.exports = { nginxStatus, listSites, siteDetails }
