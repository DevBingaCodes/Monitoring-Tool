const logsService = require("../services/logs")

// Return the live inventory used to populate the Logs page's source selectors.
const listLogSources = async (req, res) => {
    try {
        const sources = await logsService.listLogSources()
        return res.json({ success: true, sources })
    } catch (error) {
        console.error("Failed to discover log sources:", error.message)
        return res.status(500).json({
            success: false,
            message: "Failed to discover log sources."
        })
    }
}

// Return a bounded log snapshot. Provider-specific access and validation stay
// in the service layer; this handler only maps the result to an HTTP response.
const fetchLogs = async (req, res) => {
    try {
        const result = await logsService.fetchLogs({
            source: req.query.source,
            target: req.query.target,
            stream: req.query.stream,
            limit: req.query.limit,
            since: req.query.since
        })

        return res.json({
            success: true,
            ...result,
            count: result.entries.length,
            fetchedAt: new Date().toISOString()
        })
    } catch (error) {
        const statusCode = error.statusCode || 500
        if (statusCode >= 500) console.error("Failed to fetch logs:", error.message)

        return res.status(statusCode).json({
            success: false,
            message: statusCode >= 500 ? "Failed to fetch logs from the selected source." : error.message
        })
    }
}

module.exports = { fetchLogs, listLogSources }
