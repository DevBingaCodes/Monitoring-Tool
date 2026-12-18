const Docker = require("dockerode")
const { execFile } = require("child_process")
const util = require("util")

const execFileAsync = util.promisify(execFile)
const docker = new Docker({ socketPath: "/var/run/docker.sock" })
const HOST_UNITS = ["mysql.service", "mysqld.service"]

// Match MySQL images (including namespaced images such as bitnami/mysql) while
// leaving MariaDB to its own database service.
const isMysqlImage = image => {
    const imageName = image.toLowerCase()
        .split("@")[0]
        .replace(/:[^/:]+$/, "")
    const repositoryName = imageName.split("/").pop()

    return repositoryName === "mysql" ||
        repositoryName === "mysql-server" ||
        repositoryName === "percona" ||
        repositoryName === "percona-server"
}

const discoverDockerDatabases = async () => {
    try {
        const containers = await docker.listContainers({ all: true })

        return containers
            .filter(container => isMysqlImage(container.Image || ""))
            .map(container => ({
                id: container.Id,
                engine: "MySQL",
                source: "docker",
                status: container.State,
                container: (container.Names?.[0] || "").replace(/^\//, ""),
                image: container.Image,
                ports: (container.Ports || [])
                    .filter(port => port.PublicPort)
                    .map(port => ({
                        private: port.PrivatePort,
                        public: port.PublicPort,
                        type: port.Type
                    }))
            }))
    } catch (error) {
        console.error("MySQL Docker discovery failed:", error.message)
        return []
    }
}

const discoverHostDatabases = async () => {
    const databases = []
    const seenProcesses = new Set()

    for (const unit of HOST_UNITS) {
        try {
            const { stdout } = await execFileAsync(
                "systemctl",
                ["show", unit, "--no-page", "--property=LoadState", "--property=ActiveState", "--property=MainPID"],
                { timeout: 5000 }
            )
            const properties = Object.fromEntries(
                stdout.trim().split("\n").map(line => line.split("="))
            )

            if (properties.LoadState !== "loaded") continue

            // mysql.service and mysqld.service can be aliases for the same unit.
            const processId = properties.MainPID
            if (processId && processId !== "0" && seenProcesses.has(processId)) continue
            if (processId && processId !== "0") seenProcesses.add(processId)

            databases.push({
                id: `mysql-host-${unit.replace(/\.service$/, "")}`,
                engine: "MySQL",
                source: "host",
                status: properties.ActiveState === "active" ? "running" : "stopped",
                service: unit,
                port: 3306
            })
        } catch (error) {
            // An absent unit makes systemctl show exit non-zero. Continue to
            // check the other common MySQL service name.
            if (error.killed || error.signal) {
                console.error(`MySQL host discovery timed out for ${unit}:`, error.message)
            }
        }
    }

    return databases
}

const mysqlService = async () => {
    const [dockerDatabases, hostDatabases] = await Promise.all([
        discoverDockerDatabases(),
        discoverHostDatabases()
    ])

    return [...dockerDatabases, ...hostDatabases]
}

module.exports = mysqlService
