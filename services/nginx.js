const fs = require("fs/promises")
const path = require("path")
const { execFile } = require("child_process")
const { promisify } = require("util")

const execFileAsync = promisify(execFile)

// Keep host-specific locations configurable while using common Debian/Ubuntu
// defaults. These values are only used for read-only monitoring operations.
const nginxBinary = process.env.NGINX_BIN || "nginx"
const systemctlBinary = process.env.SYSTEMCTL_BIN || "systemctl"
const sudoBinary = process.env.SUDO_BIN || "sudo"
// Production PM2 deployments can opt into narrowly-scoped sudo rules for
// nginx -t and systemctl reload. File changes still run as the PM2 user.
const useSudoForNginxCommands = process.env.NGINX_USE_SUDO === "true"
const nginxSystemdUnit = process.env.NGINX_SYSTEMD_UNIT || "nginx.service"
const sitesAvailableDir = process.env.NGINX_SITES_AVAILABLE_DIR || "/etc/nginx/sites-available"
const sitesEnabledDir = process.env.NGINX_SITES_ENABLED_DIR || "/etc/nginx/sites-enabled"
const managedSiteMarker = "# Managed by Monitoring Tool. Edit through the monitoring dashboard."

// Serialize changes in this Node process so two API requests cannot overwrite
// each other's config or enabled-site symlink during validation/reload.
let mutationQueue = Promise.resolve()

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

// Run only fixed Nginx/systemd arguments through sudo when explicitly enabled.
// `-n` guarantees a missing sudoers rule fails immediately instead of hanging
// a PM2 request while waiting for an interactive password prompt.
const runNginxCommand = (command, args, options = commandOptions) => {
    if (useSudoForNginxCommands) {
        return execFileAsync(sudoBinary, ["-n", command, ...args], options)
    }
    return execFileAsync(command, args, options)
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
            ["is-active", nginxSystemdUnit],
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

// Run one config mutation at a time within this API process. The queue recovers
// after a rejected operation so a failed change does not block future requests.
const runExclusively = operation => {
    const result = mutationQueue.then(operation, operation)
    mutationQueue = result.catch(() => {})
    return result
}

// Normalize API errors into status codes the controllers can return directly.
const createManagementError = (message, statusCode = 500, details = null) => {
    const error = new Error(message)
    error.statusCode = statusCode
    if (details) error.details = details
    return error
}

const getOptionalEntry = async filePath => {
    try {
        return await fs.lstat(filePath)
    } catch (error) {
        if (isMissingPath(error)) return null
        throw error
    }
}

// Validate the API's structured site model before creating any Nginx text.
// Restricting each field prevents directives or shell fragments being injected.
const normalizeSiteSettings = (settings, { requireName = false } = {}) => {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
        throw createManagementError("A site settings object is required.", 400)
    }

    const allowedKeys = new Set(["name", "domains", "ports", "upstream", "tls"])
    const unknownKeys = Object.keys(settings).filter(key => !allowedKeys.has(key))
    if (unknownKeys.length) {
        throw createManagementError(`Unsupported site setting: ${unknownKeys[0]}.`, 400)
    }

    const name = requireName ? settings.name : undefined
    if (requireName) validateSiteName(name)

    if (!Array.isArray(settings.domains) || settings.domains.length === 0 || settings.domains.length > 20) {
        throw createManagementError("domains must contain between 1 and 20 domain names.", 400)
    }

    const domains = [...new Set(settings.domains.map(domain => {
        if (typeof domain !== "string") {
            throw createManagementError("Each domain must be a string.", 400)
        }

        const normalizedDomain = domain.trim().toLowerCase()
        const labels = normalizedDomain.replace(/^\*\./, "").split(".")
        const isValidDomain = normalizedDomain.length <= 253 &&
            labels.length > 0 &&
            labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))

        if (!isValidDomain) {
            throw createManagementError(`Invalid domain name: ${domain}.`, 400)
        }
        return normalizedDomain
    }))]

    const portsInput = settings.ports === undefined ? [80] : settings.ports
    if (!Array.isArray(portsInput) || portsInput.length === 0 || portsInput.length > 8) {
        throw createManagementError("ports must contain between 1 and 8 port numbers.", 400)
    }

    const ports = [...new Set(portsInput)]
    if (ports.some(port => !Number.isInteger(port) || port < 1 || port > 65535)) {
        throw createManagementError("Each port must be an integer between 1 and 65535.", 400)
    }

    if (typeof settings.upstream !== "string") {
        throw createManagementError("upstream must be an HTTP or HTTPS URL.", 400)
    }

    let upstreamUrl
    try {
        upstreamUrl = new URL(settings.upstream)
    } catch {
        throw createManagementError("upstream must be a valid HTTP or HTTPS URL.", 400)
    }

    if (!(["http:", "https:"].includes(upstreamUrl.protocol)) ||
        upstreamUrl.username || upstreamUrl.password || upstreamUrl.pathname !== "/" ||
        upstreamUrl.search || upstreamUrl.hash) {
        throw createManagementError("upstream must be a base HTTP or HTTPS URL without credentials, path, query, or fragment.", 400)
    }

    const tlsInput = settings.tls === undefined ? {} : settings.tls
    if (!tlsInput || typeof tlsInput !== "object" || Array.isArray(tlsInput)) {
        throw createManagementError("tls must be an object when provided.", 400)
    }

    const tlsKeys = Object.keys(tlsInput)
    if (tlsKeys.some(key => !["enabled", "certificate", "certificateKey"].includes(key))) {
        throw createManagementError("tls supports enabled, certificate, and certificateKey only.", 400)
    }

    const tlsEnabled = tlsInput.enabled === true
    let certificate = null
    let certificateKey = null
    if (tlsEnabled) {
        const validCertificatePath = value =>
            typeof value === "string" &&
            path.isAbsolute(value) &&
            path.normalize(value) === value &&
            !value.split(path.sep).includes("..") &&
            /^[A-Za-z0-9_./-]+$/.test(value)

        if (!validCertificatePath(tlsInput.certificate) || !validCertificatePath(tlsInput.certificateKey)) {
            throw createManagementError("TLS requires absolute certificate and key paths using standard path characters.", 400)
        }

        certificate = tlsInput.certificate
        certificateKey = tlsInput.certificateKey
        if (!ports.includes(443)) ports.push(443)
    }

    return {
        ...(requireName ? { name } : {}),
        domains,
        ports: ports.sort((first, second) => first - second),
        upstream: upstreamUrl.origin,
        tls: { enabled: tlsEnabled, certificate, certificateKey }
    }
}

// Generate only the server-block directives supported by this first manager
// version. User-provided strings have already been normalized and validated.
const buildSiteConfig = settings => {
    const listenDirectives = settings.ports.map(port => {
        const useTls = settings.tls.enabled && port === 443
        return `    listen ${port}${useTls ? " ssl" : ""};`
    })

    const tlsDirectives = settings.tls.enabled
        ? [
            `    ssl_certificate "${settings.tls.certificate}";`,
            `    ssl_certificate_key "${settings.tls.certificateKey}";`
        ]
        : []

    return [
        managedSiteMarker,
        "server {",
        ...listenDirectives,
        `    server_name ${settings.domains.join(" ")};`,
        ...tlsDirectives,
        "",
        "    location / {",
        `        proxy_pass ${settings.upstream};`,
        "        proxy_http_version 1.1;",
        "        proxy_set_header Host $host;",
        "        proxy_set_header X-Real-IP $remote_addr;",
        "        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
        "        proxy_set_header X-Forwarded-Proto $scheme;",
        "    }",
        "}",
        ""
    ].join("\n")
}

// Atomically replace a site file using a temporary sibling file and rename.
// The final path is never left half-written if the process stops mid-write.
const writeAtomicFile = async (filePath, content, mode = 0o644) => {
    const temporaryPath = path.join(
        path.dirname(filePath),
        `.${path.basename(filePath)}.tmp-${process.pid}-${Date.now()}`
    )

    try {
        await fs.writeFile(temporaryPath, content, { encoding: "utf8", mode, flag: "wx" })
        await fs.rename(temporaryPath, filePath)
    } catch (error) {
        await fs.rm(temporaryPath, { force: true }).catch(() => {})
        if (error.code === "EACCES" || error.code === "EPERM" || error.code === "EROFS") {
            throw createManagementError("The application user cannot write the Nginx site directory.", 403)
        }
        throw error
    }
}

const createSiteLink = async (name, targetPath) => {
    try {
        await fs.symlink(targetPath, path.join(sitesEnabledDir, name))
    } catch (error) {
        if (error.code === "EACCES" || error.code === "EPERM" || error.code === "EROFS") {
            throw createManagementError("The application user cannot change the Nginx enabled-sites directory.", 403)
        }
        if (error.code === "EEXIST") {
            throw createManagementError("An enabled site with this name already exists.", 409)
        }
        throw error
    }
}

const runNginxConfigTest = async () => {
    try {
        const result = await runNginxCommand(nginxBinary, ["-t"], {
            ...commandOptions,
            timeout: 15000
        })
        return `${result.stdout || ""}\n${result.stderr || ""}`.trim()
    } catch (error) {
        const output = `${error.stdout || ""}\n${error.stderr || ""}`.trim()
        if (error.code === "ENOENT") {
            throw createManagementError("The Nginx executable was not found.", 503)
        }
        if (error.code === "EACCES" || error.code === "EPERM") {
            throw createManagementError("The application user cannot run Nginx configuration validation.", 403)
        }
        throw createManagementError("Nginx configuration validation failed.", 422, output)
    }
}

const runNginxReload = async () => {
    try {
        const result = await runNginxCommand(
            systemctlBinary,
            ["reload", nginxSystemdUnit],
            { ...commandOptions, timeout: 15000 }
        )
        return `${result.stdout || ""}\n${result.stderr || ""}`.trim()
    } catch (error) {
        const output = `${error.stdout || ""}\n${error.stderr || ""}`.trim()
        if (error.code === "ENOENT") {
            throw createManagementError("systemctl was not found; Nginx could not be reloaded.", 503)
        }
        if (error.code === "EACCES" || error.code === "EPERM") {
            throw createManagementError("The application user is not allowed to reload Nginx.", 403)
        }
        throw createManagementError("Nginx configuration is valid, but the service reload failed.", 503, output)
    }
}

const getManagedSiteState = async (name, { requireManaged = true } = {}) => {
    const availablePath = path.join(sitesAvailableDir, name)
    const enabledPath = path.join(sitesEnabledDir, name)
    const availableEntry = await getOptionalEntry(availablePath)
    const enabledEntry = await getOptionalEntry(enabledPath)

    if (!availableEntry) {
        if (enabledEntry) throw createManagementError("This enabled site has no matching available-site file.", 409)
        return { availablePath, enabledPath, exists: false, enabled: false, contents: null, mode: 0o644 }
    }

    if (!availableEntry.isFile()) {
        throw createManagementError("This site is not a regular managed config file.", 409)
    }

    const contents = await fs.readFile(availablePath, "utf8")
    const managed = contents.includes(managedSiteMarker)
    if (requireManaged && !managed) {
        throw createManagementError("This site was not created by the Nginx manager and cannot be overwritten.", 409)
    }

    let enabled = false
    let enabledLinkTarget = null
    if (enabledEntry) {
        if (!enabledEntry.isSymbolicLink()) {
            throw createManagementError("The enabled-site entry is not a symlink and cannot be managed safely.", 409)
        }

        enabledLinkTarget = await fs.readlink(enabledPath)
        const [enabledRealPath, availableRealPath] = await Promise.all([
            fs.realpath(enabledPath),
            fs.realpath(availablePath)
        ])
        if (enabledRealPath !== availableRealPath) {
            throw createManagementError("The enabled-site symlink does not point to this site's config.", 409)
        }
        enabled = true
    }

    return {
        availablePath,
        enabledPath,
        exists: true,
        managed,
        enabled,
        enabledLinkTarget,
        contents,
        mode: availableEntry.mode & 0o777
    }
}

// Restore the exact pre-request file and enabled-link state after a failed
// validation or reload. This keeps a bad draft from remaining deployed.
const restoreManagedSiteState = async (name, previousState, { restoreLink = true } = {}) => {
    const { availablePath, enabledPath } = previousState

    if (previousState.exists) {
        await writeAtomicFile(availablePath, previousState.contents, previousState.mode)
    } else {
        await fs.rm(availablePath, { force: true })
    }

    if (restoreLink) {
        await fs.rm(enabledPath, { force: true })
        if (previousState.enabledLinkTarget) {
            await createSiteLink(name, previousState.enabledLinkTarget)
        }
    }
}

const applyManagedSite = (name, settings, operation) => runExclusively(async () => {
    validateSiteName(name)
    const previousState = await getManagedSiteState(name)

    if (operation === "add" && previousState.exists) {
        throw createManagementError("A site with this name already exists.", 409)
    }
    if (operation === "update" && !previousState.exists) {
        throw createManagementError("Nginx site was not found.", 404)
    }

    const config = buildSiteConfig(settings)
    const shouldRemainEnabled = operation === "add" || previousState.enabled
    let reloadAttempted = false
    let linkChanged = false

    try {
        await writeAtomicFile(previousState.availablePath, config, previousState.mode)

        // A disabled site is linked temporarily so nginx -t includes the draft.
        // The temporary link is removed again after validation; no reload occurs.
        if (shouldRemainEnabled && operation === "add") {
            await createSiteLink(name, previousState.availablePath)
            linkChanged = true
        } else if (!shouldRemainEnabled) {
            await createSiteLink(name, previousState.availablePath)
            linkChanged = true
        }

        const validationOutput = await runNginxConfigTest()

        if (!shouldRemainEnabled) {
            await fs.rm(previousState.enabledPath, { force: true })
            linkChanged = false
            return { name, enabled: false, configPath: previousState.availablePath, validationOutput }
        }

        reloadAttempted = true
        const reloadOutput = await runNginxReload()
        return {
            name,
            enabled: true,
            configPath: previousState.availablePath,
            validationOutput,
            reloadOutput
        }
    } catch (error) {
        try {
            await restoreManagedSiteState(name, previousState, { restoreLink: linkChanged })
        } catch (rollbackError) {
            error.rollbackMessage = rollbackError.message
        }

        // If reload itself failed, ask Nginx to load the restored config too.
        if (reloadAttempted) {
            try {
                await runNginxConfigTest()
                await runNginxReload()
            } catch (rollbackReloadError) {
                error.rollbackReloadMessage = rollbackReloadError.message
            }
        }
        throw error
    }
})

const addSite = settings => {
    const normalizedSettings = normalizeSiteSettings(settings, { requireName: true })
    return applyManagedSite(normalizedSettings.name, normalizedSettings, "add")
}

const updateSite = (name, settings) => {
    if (settings?.name !== undefined && settings.name !== name) {
        throw createManagementError("The site name in the request must match the URL name.", 400)
    }
    const normalizedSettings = normalizeSiteSettings(settings)
    return applyManagedSite(name, normalizedSettings, "update")
}

// Enable a preserved, manager-owned config by linking it into sites-enabled.
// The link is removed again if validation or reload fails.
const enableSite = name => runExclusively(async () => {
    validateSiteName(name)
    const state = await getManagedSiteState(name, { requireManaged: false })
    if (!state.exists) throw createManagementError("Nginx site was not found.", 404)
    if (state.enabled) throw createManagementError("Nginx site is already enabled.", 409)

    let reloadAttempted = false
    let linkCreated = false
    try {
        await createSiteLink(name, state.availablePath)
        linkCreated = true
        const validationOutput = await runNginxConfigTest()
        reloadAttempted = true
        const reloadOutput = await runNginxReload()

        return { name, enabled: true, validationOutput, reloadOutput }
    } catch (error) {
        if (linkCreated) {
            await fs.rm(state.enabledPath, { force: true }).catch(rollbackError => {
                error.rollbackMessage = rollbackError.message
            })
        }

        if (reloadAttempted) {
            try {
                await runNginxConfigTest()
                await runNginxReload()
            } catch (rollbackReloadError) {
                error.rollbackReloadMessage = rollbackReloadError.message
            }
        }
        throw error
    }
})

const disableSite = name => runExclusively(async () => {
    validateSiteName(name)
    const state = await getManagedSiteState(name, { requireManaged: false })
    if (!state.exists) throw createManagementError("Nginx site was not found.", 404)
    if (!state.enabled) throw createManagementError("Nginx site is already disabled.", 409)

    let reloadAttempted = false
    let linkRemoved = false
    try {
        try {
            await fs.rm(state.enabledPath)
        } catch (error) {
            if (error.code === "EACCES" || error.code === "EPERM" || error.code === "EROFS") {
                throw createManagementError(
                    "The PM2 user cannot modify the Nginx enabled-sites directory.",
                    403
                )
            }
            throw error
        }
        linkRemoved = true
        const validationOutput = await runNginxConfigTest()
        reloadAttempted = true
        const reloadOutput = await runNginxReload()

        return {
            name,
            enabled: false,
            configPreserved: true,
            validationOutput,
            reloadOutput
        }
    } catch (error) {
        if (linkRemoved) {
            try {
                await createSiteLink(name, state.enabledLinkTarget)
            } catch (rollbackError) {
                error.rollbackMessage = rollbackError.message
            }
        }

        if (reloadAttempted) {
            try {
                await runNginxConfigTest()
                await runNginxReload()
            } catch (rollbackReloadError) {
                error.rollbackReloadMessage = rollbackReloadError.message
            }
        }
        throw error
    }
})

// Validate the active on-disk configuration without reloading or changing files.
const validateConfiguration = () => runExclusively(async () => ({
    valid: true,
    output: await runNginxConfigTest()
}))

// Always validate immediately before reload, even when the caller already ran
// the standalone validation endpoint; this closes the gap if files changed.
const validateAndReload = () => runExclusively(async () => {
    const validationOutput = await runNginxConfigTest()
    const reloadOutput = await runNginxReload()
    return { valid: true, reloaded: true, validationOutput, reloadOutput }
})

module.exports = {
    addSite,
    buildSiteConfig,
    disableSite,
    enableSite,
    listSites,
    nginxStatus,
    siteDetails,
    updateSite,
    validateAndReload,
    validateConfiguration
}
