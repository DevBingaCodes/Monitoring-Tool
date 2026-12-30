const path = require("path")
const { spawn } = require("child_process")

const defaultHelperPath = path.resolve(__dirname, "../scripts/monitoring-ufw-helper.py")
const helperPath = process.env.UFW_HELPER_PATH || defaultHelperPath
const sudoBinary = process.env.SUDO_BIN || "/usr/bin/sudo"
const pythonBinary = process.env.UFW_PYTHON_BIN || "/usr/bin/python3"
const useSudo = process.env.UFW_USE_SUDO === "true"

// Attach an HTTP status to service errors so the controller can return a
// useful client error without exposing a raw process stack trace.
const createFirewallError = (message, statusCode = 500, details = null) => {
    const error = new Error(message)
    error.statusCode = statusCode
    if (details) error.details = details
    return error
}

// The privileged helper is a tiny, root-owned boundary around UFW. In local
// development this runs with the API's user; in production sudo may execute
// the separately installed root-owned copy with one exact sudoers entry.
const invokeHelper = request => new Promise((resolve, reject) => {
    if (useSudo && !process.env.UFW_HELPER_PATH) {
        reject(createFirewallError(
            "UFW_USE_SUDO requires UFW_HELPER_PATH to point to the installed root-owned helper.",
            503
        ))
        return
    }

    const command = useSudo ? sudoBinary : pythonBinary
    const args = useSudo ? ["-n", helperPath] : [helperPath]
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] })
    const stdout = []
    const stderr = []
    let stdoutBytes = 0
    let stderrBytes = 0
    let finished = false

    const finishWithError = error => {
        if (finished) return
        finished = true
        clearTimeout(timeoutId)
        child.kill("SIGKILL")
        reject(error)
    }

    const timeoutId = setTimeout(() => {
        finishWithError(createFirewallError("The UFW helper timed out.", 504))
    }, 20000)

    child.on("error", error => {
        const statusCode = error.code === "ENOENT" ? 503 : 500
        finishWithError(createFirewallError(
            error.code === "ENOENT"
                ? "The UFW helper or sudo executable was not found."
                : "Could not start the UFW helper.",
            statusCode
        ))
    })

    child.stdout.on("data", chunk => {
        stdoutBytes += chunk.length
        if (stdoutBytes > 1024 * 1024) {
            finishWithError(createFirewallError("The UFW helper returned too much output.", 502))
            return
        }
        stdout.push(chunk)
    })

    child.stderr.on("data", chunk => {
        stderrBytes += chunk.length
        if (stderrBytes <= 64 * 1024) stderr.push(chunk)
    })

    child.on("close", exitCode => {
        if (finished) return
        finished = true
        clearTimeout(timeoutId)

        const output = Buffer.concat(stdout).toString("utf8").trim()
        const processError = Buffer.concat(stderr).toString("utf8").trim()

        let result
        try {
            result = JSON.parse(output)
        } catch {
            const denied = /not allowed|not permitted|a password is required/i.test(processError)
            reject(createFirewallError(
                denied
                    ? "The PM2 user is not authorized to run the UFW helper."
                    : "The UFW helper returned an invalid response.",
                denied ? 403 : 502,
                processError || output || null
            ))
            return
        }

        if (!result.success) {
            reject(createFirewallError(
                result.message || "The UFW operation failed.",
                result.statusCode || 500,
                result.details || null
            ))
            return
        }

        if (exitCode !== 0) {
            reject(createFirewallError("The UFW helper exited unsuccessfully.", 502, processError || null))
            return
        }

        resolve(result.data)
    })

    child.stdin.on("error", () => {
        // The helper may close stdin early when it cannot start UFW. Its
        // structured response on stdout/stderr is handled by the close event.
    })
    child.stdin.end(JSON.stringify(request))
})

// Expose one service function per API capability. The helper revalidates every
// request itself because production may execute it with root privileges.
const getStatus = () => invokeHelper({ operation: "status" })
const getRules = () => invokeHelper({ operation: "rules" })
const getApplications = () => invokeHelper({ operation: "applications" })
const previewRule = rule => invokeHelper({ operation: "preview", rule })
const applyRule = rule => invokeHelper({ operation: "apply", rule })
const removeRule = id => invokeHelper({ operation: "remove", id })

module.exports = {
    applyRule,
    createFirewallError,
    getApplications,
    getRules,
    getStatus,
    previewRule,
    removeRule
}
