const { execFile } = require("child_process")
const { promisify } = require("util")
const { createLogError } = require("./shared")

const execFileAsync = promisify(execFile)
const journalctlBinary = process.env.JOURNALCTL_BIN || "journalctl"

const runJournalctl = async ({ unit, limit, since }) => {
    const args = ["--no-pager", "--output=short-iso-precise", "--lines", String(limit)]
    if (unit) args.push("--unit", unit)
    if (since) args.push("--since", since)

    try {
        const { stdout } = await execFileAsync(journalctlBinary, args, {
            encoding: "utf8",
            timeout: 10000,
            maxBuffer: 2 * 1024 * 1024
        })
        return stdout.split(/\r?\n/).filter(Boolean).map(message => ({
            stream: "journal",
            message
        }))
    } catch (error) {
        if (error.code === "ENOENT") {
            throw createLogError("journalctl is not installed or is not available in PATH.", 503)
        }
        if (/permission denied|not seeing messages/i.test(`${error.stderr || ""} ${error.message}`)) {
            throw createLogError("The application user cannot read the system journal.", 403)
        }
        throw error
    }
}

const fetchSystemLogs = options => runJournalctl(options)

const fetchUnitLogs = (unit, options) => {
    if (typeof unit !== "string" || !/^[A-Za-z0-9_.@-]+\.service$/.test(unit)) {
        throw createLogError("A valid systemd service unit is required.", 400)
    }
    return runJournalctl({ ...options, unit })
}

module.exports = { fetchSystemLogs, fetchUnitLogs }
