const fs = require("fs/promises")

const MAX_TAIL_BYTES = 2 * 1024 * 1024

const createLogError = (message, statusCode = 500) => {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

// Read only the end of a log file so large, long-running logs stay bounded.
const readTailLines = async (filePath, limit) => {
    if (limit <= 0) return []
    let fileHandle

    try {
        fileHandle = await fs.open(filePath, "r")
        const fileStats = await fileHandle.stat()
        if (fileStats.size === 0) return []

        const byteCount = Math.min(fileStats.size, MAX_TAIL_BYTES)
        const buffer = Buffer.alloc(byteCount)
        const start = Math.max(0, fileStats.size - byteCount)
        await fileHandle.read(buffer, 0, byteCount, start)

        let content = buffer.toString("utf8")
        // The first line may begin mid-entry when the file exceeds our byte cap.
        if (start > 0) content = content.slice(content.indexOf("\n") + 1)

        return content.split(/\r?\n/).filter(Boolean).slice(-limit)
    } catch (error) {
        if (error.code === "ENOENT") return []
        if (error.code === "EACCES" || error.code === "EPERM") {
            throw createLogError("The application user cannot read this log file.", 403)
        }
        throw error
    } finally {
        await fileHandle?.close().catch(() => {})
    }
}

const normalizeSince = value => {
    if (value === undefined || value === null || value === "") return null

    const timestamp = Date.parse(value)
    if (!Number.isFinite(timestamp)) {
        throw createLogError("The since value must be a valid date or ISO timestamp.", 400)
    }

    return new Date(timestamp).toISOString()
}

const getTimestamp = message => {
    const isoTimestamp = message.match(/^(\d{4}-\d{2}-\d{2}[T ][^\s]+)/)
    if (isoTimestamp && Number.isFinite(Date.parse(isoTimestamp[1]))) {
        return new Date(isoTimestamp[1]).toISOString()
    }

    const nginxTimestamp = message.match(/\[(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-]\d{4})\]/)
    if (nginxTimestamp) {
        const [, day, monthName, year, hour, minute, second, offset] = nginxTimestamp
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        const month = String(months.indexOf(monthName) + 1).padStart(2, "0")
        const isoOffset = `${offset.slice(0, 3)}:${offset.slice(3)}`
        const parsedTimestamp = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${isoOffset}`)
        if (months.includes(monthName) && Number.isFinite(parsedTimestamp.getTime())) {
            return parsedTimestamp.toISOString()
        }
    }

    return null
}

const normalizeEntries = (source, target, entries) => entries.map((entry, index) => {
    const message = typeof entry === "string" ? entry : entry.message
    return {
        id: `${source}-${target}-${index}`,
        timestamp: entry.timestamp || getTimestamp(message),
        source,
        target,
        stream: entry.stream || "log",
        message
    }
})

module.exports = {
    createLogError,
    getTimestamp,
    normalizeEntries,
    normalizeSince,
    readTailLines
}
