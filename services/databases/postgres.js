const Docker = require("dockerode")
const { execFile } = require("child_process")
const util = require("util")

const execFileAsync = util.promisify(execFile)
const docker = new Docker({ socketPath: "/var/run/docker.sock" })

const isPostgresImage = image => {
    const repository = image.toLowerCase()
        .split("@")[0]
        .replace(/:[^/:]+$/, "")
        .split("/")
        .pop()

    return repository === "postgres" || repository === "postgresql" || repository === "postgis"
}

const discoverDockerDatabases = async () => {
    try {
        const containers = await docker.listContainers({ all: true })

        return containers
            .filter(container => isPostgresImage(container.Image || ""))
            .map(container => ({
                id: container.Id,
                engine: "PostgreSQL",
                source: "docker",
                status: container.State,
                container: (container.Names?.[0] || "").replace(/^\//, ""),
                image: container.Image,
                port: container.Ports?.find(port => port.PrivatePort === 5432)?.PublicPort || null
            }))
    } catch (error) {
        console.error("PostgreSQL Docker discovery failed:", error.message)
        return []
    }
}

const discoverHostClusters = async () => {
    try {
        const { stdout } = await execFileAsync(
            "/usr/bin/pg_lsclusters",
            ["--no-header"],
            { timeout: 5000 }
        )
        const clusters = stdout.trim().split("\n").filter(Boolean)

        return clusters.flatMap(line => {
            const parts = line.trim().split(/\s+/)
            if (parts.length < 7) {
                console.warn("Skipping malformed PostgreSQL cluster entry:", line)
                return []
            }

            const [version, cluster, port, clusterStatus, owner, dataDirectory, ...logFileParts] = parts
            const online = clusterStatus === "online"

            return [{
                id: `postgres-host-${version}-${cluster}`,
                engine: "PostgreSQL",
                source: "host",
                status: online ? "running" : "stopped",
                clusterStatus,
                service: `postgresql@${version}-${cluster}.service`,
                version,
                cluster,
                port: Number(port),
                owner,
                dataDirectory,
                logFile: logFileParts.join(" ")
            }]
        })
    } catch (error) {
        // This utility is supplied by postgresql-common on Debian/Ubuntu.
        // A missing utility must not hide databases detected through Docker.
        if (error.killed || error.signal) {
            console.error("PostgreSQL host discovery timed out:", error.message)
        }
        return []
    }
}

const postgresService = async () => {
    const [dockerDatabases, hostClusters] = await Promise.all([
        discoverDockerDatabases(),
        discoverHostClusters()
    ])

    return [...dockerDatabases, ...hostClusters]
}

module.exports = postgresService
