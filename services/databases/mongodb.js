const Docker = require("dockerode")
const { execFile } = require("child_process")
const util = require("util")

const execFileAsync = util.promisify(execFile)
const docker = new Docker({ socketPath: "/var/run/docker.sock" })

const isMongoImage = image => {
    const repository = image.toLowerCase()
        .split("@")[0]
        .replace(/:[^/:]+$/, "")
        .split("/")
        .pop()

    return repository === "mongo" || repository === "mongodb"
}

const discoverDockerDatabases = async () => {
    try {
        const containers = await docker.listContainers({ all: true })

        return containers
            .filter(container => isMongoImage(container.Image || ""))
            .map(container => ({
                id: container.Id,
                engine: "MongoDB",
                source: "docker",
                status: container.State,
                container: (container.Names?.[0] || "").replace(/^\//, ""),
                image: container.Image
            }))
    } catch (error) {
        console.error("MongoDB Docker discovery failed:", error.message)
        return []
    }
}

const discoverHostDatabase = async () => {
    try {
        const { stdout } = await execFileAsync(
            "systemctl",
            ["show", "mongod.service", "--no-page", "--property=LoadState", "--property=ActiveState", "--property=SubState", "--property=MainPID"],
            { timeout: 5000 }
        )
        const properties = Object.fromEntries(
            stdout.trim().split("\n").map(line => line.split("="))
        )

        if (properties.LoadState !== "loaded") return []

        const isRunning = properties.ActiveState === "active" && properties.SubState === "running"
        return [{
            id: "mongodb-system",
            engine: "MongoDB",
            source: "systemd",
            service: "mongod.service",
            systemdState: `${properties.ActiveState} (${properties.SubState})`,
            status: isRunning ? "running" : "stopped",
            pid: Number(properties.MainPID) || null
        }]
    } catch (error) {
        // A missing unit means MongoDB is not installed as a host service.
        if (error.killed || error.signal) {
            console.error("MongoDB host discovery timed out:", error.message)
        }
        return []
    }
}

const mongoService = async () => {
    const [dockerDatabases, hostDatabases] = await Promise.all([
        discoverDockerDatabases(),
        discoverHostDatabase()
    ])

    return [...dockerDatabases, ...hostDatabases]
}

module.exports = mongoService
