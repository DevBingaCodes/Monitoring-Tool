const { execFile } = require("child_process")
const { promisify } = require("util")
const dockerLogs = require("./docker")
const { createLogError } = require("./shared")
const { fetchUnitLogs } = require("./system")

const execFileAsync = promisify(execFile)
const DATABASE_IMAGE_NAMES = new Set([
    "postgres", "postgresql", "postgis", "mysql", "mysql-server", "percona", "percona-server",
    "mariadb", "mongo", "mongodb", "redis", "redis-server"
])

const getDatabaseEngineFromImage = image => {
    const imageName = (image || "").toLowerCase().split("@")[0].replace(/:[^/:]+$/, "").split("/").pop()
    if (!DATABASE_IMAGE_NAMES.has(imageName)) return null

    if (["postgres", "postgresql", "postgis"].includes(imageName)) return "PostgreSQL"
    if (["mysql", "mysql-server", "percona", "percona-server"].includes(imageName)) return "MySQL"
    if (["mariadb"].includes(imageName)) return "MariaDB"
    if (["mongo", "mongodb"].includes(imageName)) return "MongoDB"
    return "Redis"
}

const getDatabaseEngineFromUnit = unit => {
    if (/^postgresql(?:@.*)?\.service$/.test(unit)) return "PostgreSQL"
    if (/^(?:mysql|mysqld)\.service$/.test(unit)) return "MySQL"
    if (/^mariadb\.service$/.test(unit)) return "MariaDB"
    if (/^(?:mongo|mongod)\.service$/.test(unit)) return "MongoDB"
    if (/^redis(?:-server)?\.service$/.test(unit)) return "Redis"
    return null
}

const listHostDatabaseTargets = async () => {
    try {
        const { stdout } = await execFileAsync(
            process.env.SYSTEMCTL_BIN || "systemctl",
            ["list-units", "--all", "--type=service", "--no-legend", "--plain"],
            { encoding: "utf8", timeout: 10000, maxBuffer: 1024 * 1024 }
        )

        return stdout.split(/\r?\n/).flatMap(line => {
            const unit = line.trim().split(/\s+/)[0]
            const engine = getDatabaseEngineFromUnit(unit || "")
            if (!engine) return []

            return [{
                id: `host:${unit}`,
                name: unit,
                engine,
                kind: "host",
                service: unit
            }]
        })
    } catch (error) {
        // Docker database targets can still be shown if systemd is unavailable.
        console.warn("Could not list host database service units:", error.message)
        return []
    }
}

const listDockerDatabaseTargets = async () => {
    try {
        const containers = await dockerLogs.listDockerTargets()
        return containers.flatMap(container => {
            const engine = getDatabaseEngineFromImage(container.image)
            if (!engine) return []

            return [{
                id: `docker:${container.id}`,
                name: container.name,
                engine,
                kind: "docker",
                containerId: container.id,
                state: container.state
            }]
        })
    } catch (error) {
        console.warn("Could not list Docker database containers:", error.message)
        return []
    }
}

const listDatabaseTargets = async () => {
    const [hostTargets, dockerTargets] = await Promise.all([
        listHostDatabaseTargets(),
        listDockerDatabaseTargets()
    ])
    return [...hostTargets, ...dockerTargets].sort((first, second) => first.name.localeCompare(second.name))
}

const fetchDatabaseLogs = async (targetId, options) => {
    const targets = await listDatabaseTargets()
    const target = targets.find(item => item.id === targetId)
    if (!target) throw createLogError("Database log target was not found.", 404)

    if (target.kind === "docker") {
        return dockerLogs.fetchDockerLogs(target.containerId, { ...options, stream: options.stream })
    }

    return fetchUnitLogs(target.service, options)
}

module.exports = { fetchDatabaseLogs, listDatabaseTargets }
