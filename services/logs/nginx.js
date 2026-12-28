const { createLogError, readTailLines } = require("./shared")

const logFiles = {
    access: process.env.NGINX_ACCESS_LOG_PATH || "/var/log/nginx/access.log",
    error: process.env.NGINX_ERROR_LOG_PATH || "/var/log/nginx/error.log"
}

const listNginxTargets = () => [{
    id: "nginx",
    name: "Nginx",
    streams: ["access", "error"]
}]

const fetchNginxLogs = async ({ stream = "error", limit }) => {
    if (!["access", "error", "all"].includes(stream)) {
        throw createLogError("Nginx stream must be access, error, or all.", 400)
    }

    const streams = stream === "all" ? ["access", "error"] : [stream]
    const baseLimit = Math.floor(limit / streams.length)
    const remainder = limit % streams.length
    const output = await Promise.all(streams.map(async (name, index) => {
        const streamLimit = stream === "all" ? baseLimit + (index < remainder ? 1 : 0) : limit
        const lines = await readTailLines(logFiles[name], streamLimit)
        return lines.map(message => ({ stream: name, message }))
    }))

    return output.flat()
}

module.exports = { fetchNginxLogs, listNginxTargets }
