const nginxService = require("../services/nginx")

// GET /nginx/status
// Report Nginx installation and systemd service state. Inspection failures are
// logged on the server, while the response stays generic for API consumers.
const nginxStatus = async (req, res) => {
    try {
        const status = await nginxService.nginxStatus()

        return res.json({
            success: true,
            status
        })
    } catch (error) {
        console.error("Failed to inspect Nginx status:", error.message)

        return res.status(500).json({
            success: false,
            message: "Failed to inspect Nginx status."
        })
    }
}

// GET /nginx/sites
// List site files found in the configured available/enabled directories. The
// service returns a stable alphabetical order and this handler adds the count.
const listSites = async (req, res) => {
    try {
        const sites = await nginxService.listSites()

        return res.json({
            success: true,
            count: sites.length,
            sites
        })
    } catch (error) {
        console.error("Failed to list Nginx sites:", error.message)

        return res.status(500).json({
            success: false,
            message: "Failed to list Nginx sites."
        })
    }
}

// GET /nginx/sites/:name
// Return one site's config and enabled/available state. The service attaches
// 400/403/404 status codes for expected input and lookup failures; unexpected
// host I/O errors are logged and returned as a generic 500 response.
const siteDetails = async (req, res) => {
    try {
        const site = await nginxService.siteDetails(req.params.name)

        return res.json({
            success: true,
            site
        })
    } catch (error) {
        const statusCode = error.statusCode || 500

        if (statusCode >= 500) {
            console.error("Failed to read Nginx site details:", error.message)
        }

        return res.status(statusCode).json({
            success: false,
            message: statusCode === 500
                ? "Failed to read Nginx site details."
                : error.message
        })
    }
}

module.exports = { nginxStatus, listSites, siteDetails }
