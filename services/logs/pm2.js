const pm2 = require("pm2")
const { createLogError, readTailLines } = require("./shared")

const getPm2Processes = async () => new Promise((resolve, reject) => {
    pm2.connect(connectError => {
        if (connectError) return reject(connectError)

        pm2.list((listError, processes) => {
            pm2.disconnect()
            if (listError) return reject(listError)
            resolve(processes || [])
        })
    })
})

const listPm2Targets = async () => {
    const processes = await getPm2Processes()

    return processes.map(process => ({
        id: String(process.pm_id),
        name: process.name,
        status: process.pm2_env?.status || "unknown"
    }))
}

// PM2 records the output file paths with each process. Preserve the path
// remapping used by the existing container deployment configuration.
const resolvePm2LogPath = hostPath => {
    if (!hostPath) return null

    const hostPm2Home = process.env.HOST_PM2_HOME
    const containerPm2Home = process.env.PM2_HOME
    if (hostPm2Home && containerPm2Home) {
        return hostPath.replace(hostPm2Home, containerPm2Home)
    }

    // Native PM2 deployments should read the exact path PM2 reports.
    return hostPath
}

const fetchPm2Logs = async (processId, { limit, stream = "all" }) => {
    if (!/^\d+$/.test(String(processId))) {
        throw createLogError("A valid PM2 process ID is required.", 400)
    }
    if (!["all", "stdout", "stderr"].includes(stream)) {
        throw createLogError("PM2 stream must be all, stdout, or stderr.", 400)
    }

    const processes = await getPm2Processes()
    const process = processes.find(item => String(item.pm_id) === String(processId))
    if (!process) throw createLogError("PM2 application was not found.", 404)

    const logFiles = [
        { stream: "stdout", path: resolvePm2LogPath(process.pm2_env?.pm_out_log_path) },
        { stream: "stderr", path: resolvePm2LogPath(process.pm2_env?.pm_err_log_path) }
    ].filter(logFile => logFile.path && (stream === "all" || stream === logFile.stream))
    const baseLimit = logFiles.length ? Math.floor(limit / logFiles.length) : 0
    const remainder = logFiles.length ? limit % logFiles.length : 0

    const output = await Promise.all(logFiles.map(async (logFile, index) => {
        const streamLimit = stream === "all" ? baseLimit + (index < remainder ? 1 : 0) : limit
        const lines = await readTailLines(logFile.path, streamLimit)
        return lines.map(message => ({ stream: logFile.stream, message }))
    }))

    return output.flat()
}

module.exports = { fetchPm2Logs, listPm2Targets }
