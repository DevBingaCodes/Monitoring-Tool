const dockerLogs = require("./docker")
const pm2Logs = require("./pm2")
const nginxLogs = require("./nginx")
const systemLogs = require("./system")
const databaseLogs = require("./database")
const { createLogError, normalizeEntries, normalizeSince } = require("./shared")

const DEFAULT_LIMIT = 200
const MAX_LIMIT = 1000

const getLimit = value => {
    if (value === undefined || value === "") return DEFAULT_LIMIT
    const limit = Number(value)
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
        throw createLogError(`limit must be an integer between 1 and ${MAX_LIMIT}.`, 400)
    }
    return limit
}

const safelyListTargets = async (label, listTargets) => {
    try {
        return await listTargets()
    } catch (error) {
        // Source discovery is best-effort. A missing daemon should not hide
        // log targets from other providers on the same host.
        console.warn(`Could not discover ${label} log targets:`, error.message)
        return []
    }
}

const listLogSources = async () => {
    const [dockerTargets, pm2Targets, databaseTargets] = await Promise.all([
        safelyListTargets("Docker", dockerLogs.listDockerTargets),
        safelyListTargets("PM2", pm2Logs.listPm2Targets),
        safelyListTargets("database", databaseLogs.listDatabaseTargets)
    ])

    return [
        {
            id: "system",
            name: "System",
            targets: [{ id: "host", name: "Host system" }],
            streams: ["journal"]
        },
        {
            id: "nginx",
            name: "Nginx",
            targets: nginxLogs.listNginxTargets(),
            streams: ["access", "error", "all"]
        },
        {
            id: "docker",
            name: "Docker",
            targets: dockerTargets,
            streams: ["all", "stdout", "stderr"]
        },
        {
            id: "pm2",
            name: "PM2 applications",
            targets: pm2Targets,
            streams: ["all", "stdout", "stderr"]
        },
        {
            id: "database",
            name: "Databases",
            targets: databaseTargets,
            streams: ["all"]
        }
    ]
}

const fetchLogs = async ({ source, target, stream, limit: requestedLimit, since: sinceValue }) => {
    if (!source) throw createLogError("A log source is required.", 400)

    const limit = getLimit(requestedLimit)
    const since = normalizeSince(sinceValue)
    let selectedTarget = target
    let selectedStream = stream
    let entries

    switch (source) {
        case "system":
            selectedTarget = selectedTarget || "host"
            if (selectedTarget !== "host") {
                throw createLogError("System logs use the host target.", 400)
            }
            selectedStream = "journal"
            entries = await systemLogs.fetchSystemLogs({ limit, since })
            break

        case "nginx":
            selectedTarget = selectedTarget || "nginx"
            if (selectedTarget !== "nginx") {
                throw createLogError("Nginx log target was not found.", 404)
            }
            selectedStream = selectedStream || "error"
            entries = await nginxLogs.fetchNginxLogs({ stream: selectedStream, limit })
            break

        case "docker":
            if (!selectedTarget) throw createLogError("A Docker container target is required.", 400)
            selectedStream = selectedStream || "all"
            entries = await dockerLogs.fetchDockerLogs(selectedTarget, { stream: selectedStream, limit, since })
            break

        case "pm2":
            if (!selectedTarget) throw createLogError("A PM2 process target is required.", 400)
            selectedStream = selectedStream || "all"
            entries = await pm2Logs.fetchPm2Logs(selectedTarget, { stream: selectedStream, limit })
            break

        case "database":
            if (!selectedTarget) throw createLogError("A database log target is required.", 400)
            selectedStream = selectedStream || "all"
            entries = await databaseLogs.fetchDatabaseLogs(selectedTarget, {
                stream: selectedStream,
                limit,
                since
            })
            break

        default:
            throw createLogError("Unknown log source.", 400)
    }

    return {
        source,
        target: selectedTarget,
        stream: selectedStream,
        entries: normalizeEntries(source, selectedTarget, entries)
    }
}

module.exports = { fetchLogs, listLogSources }
