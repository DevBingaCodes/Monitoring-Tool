const Docker = require("dockerode")
const { createLogError } = require("./shared")

const docker = new Docker({ socketPath: process.env.DOCKER_SOCKET || "/var/run/docker.sock" })

const listDockerTargets = async () => {
    const containers = await docker.listContainers({ all: true })

    return containers.map(container => ({
        id: container.Id,
        name: (container.Names?.[0] || container.Id.slice(0, 12)).replace(/^\//, ""),
        state: container.State,
        image: container.Image
    }))
}

const isContainerId = value => typeof value === "string" && /^[a-f\d]{12,64}$/i.test(value)

// Docker returns multiplexed stdout/stderr frames for non-TTY containers.
// Decode those frames, but keep a plain-text fallback for TTY containers.
const decodeDockerBuffer = buffer => {
    if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer || "")

    const entries = []
    let offset = 0
    let hasFrames = buffer.length > 0

    while (offset < buffer.length) {
        if (offset + 8 > buffer.length) {
            hasFrames = false
            break
        }

        const streamType = buffer[offset]
        const payloadLength = buffer.readUInt32BE(offset + 4)
        const payloadStart = offset + 8
        const payloadEnd = payloadStart + payloadLength

        if (![1, 2].includes(streamType) || payloadEnd > buffer.length) {
            hasFrames = false
            break
        }

        const stream = streamType === 1 ? "stdout" : "stderr"
        const payload = buffer.toString("utf8", payloadStart, payloadEnd)
        for (const line of payload.split(/\r?\n/).filter(Boolean)) {
            entries.push({ stream, message: line })
        }
        offset = payloadEnd
    }

    if (hasFrames) return entries

    return buffer.toString("utf8").split(/\r?\n/).filter(Boolean).map(message => ({
        stream: "log",
        message
    }))
}

const fetchDockerLogs = async (containerId, { limit, since, stream = "all" }) => {
    if (!isContainerId(containerId)) {
        throw createLogError("A valid Docker container ID is required.", 400)
    }
    if (!["all", "stdout", "stderr"].includes(stream)) {
        throw createLogError("Docker stream must be all, stdout, or stderr.", 400)
    }

    try {
        const container = docker.getContainer(containerId)
        const options = {
            stdout: stream !== "stderr",
            stderr: stream !== "stdout",
            timestamps: true,
            tail: String(limit)
        }
        if (since) options.since = Math.floor(Date.parse(since) / 1000)

        const output = await container.logs(options)
        const entries = decodeDockerBuffer(output)
        return stream === "all" ? entries : entries.filter(entry => entry.stream === stream || entry.stream === "log")
    } catch (error) {
        if (error.statusCode === 404 || error.status === 404 || error.reason === "no such container") {
            throw createLogError("Docker container was not found.", 404)
        }
        if (error.statusCode) throw error
        throw error
    }
}

module.exports = { fetchDockerLogs, listDockerTargets }
