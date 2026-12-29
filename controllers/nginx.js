const nginxService = require("../services/nginx")

// Convert service errors into one consistent API shape. Expected input and
// permission errors keep their status/message; unexpected failures stay generic.
const sendNginxError = (res, error, fallbackMessage) => {
    const statusCode = error.statusCode || 500
    if (statusCode >= 500) {
        console.error("Nginx request failed:", error.message)
    }

    return res.status(statusCode).json({
        success: false,
        message: statusCode >= 500 ? fallbackMessage : error.message,
        ...(error.details ? { details: error.details } : {}),
        ...(error.rollbackMessage ? { rollbackWarning: error.rollbackMessage } : {}),
        ...(error.rollbackReloadMessage ? { rollbackReloadWarning: error.rollbackReloadMessage } : {})
    })
}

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
        return sendNginxError(res, error, "Failed to inspect Nginx status.")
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
        return sendNginxError(res, error, "Failed to list Nginx sites.")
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
        return sendNginxError(res, error, "Failed to read Nginx site details.")
    }
}

// POST /nginx/sites/add
// Create a manager-owned site from a structured settings object. The service
// writes the config, enables it, validates the full Nginx tree, and reloads.
const addSite = async (req, res) => {
    try {
        const site = await nginxService.addSite(req.body)
        return res.status(201).json({
            success: true,
            message: "Nginx site created, validated, and enabled.",
            site
        })
    } catch (error) {
        return sendNginxError(res, error, "Failed to create Nginx site.")
    }
}

// PUT /nginx/sites/:name/update
// Replace the managed settings for one site. Disabled sites remain disabled;
// enabled sites are validated and reloaded after their config is updated.
const updateSite = async (req, res) => {
    try {
        const site = await nginxService.updateSite(req.params.name, req.body)
        return res.json({
            success: true,
            message: site.enabled
                ? "Nginx site updated and reloaded."
                : "Disabled Nginx site config updated and validated.",
            site
        })
    } catch (error) {
        return sendNginxError(res, error, "Failed to update Nginx site.")
    }
}

// POST /nginx/sites/:name/enable
// Create an enabled-sites symlink for a preserved manager-owned site, then
// validate and reload. The service removes the link again if either step fails.
const enableSite = async (req, res) => {
    try {
        const site = await nginxService.enableSite(req.params.name)
        return res.json({
            success: true,
            message: "Nginx site enabled and reloaded.",
            site
        })
    } catch (error) {
        return sendNginxError(res, error, "Failed to enable Nginx site.")
    }
}

// DELETE /nginx/sites/:name/disable
// Remove only the enabled-site symlink. The available config remains on disk
// so the operator can re-enable or inspect the site later.
const disableSite = async (req, res) => {
    try {
        const site = await nginxService.disableSite(req.params.name)
        return res.json({
            success: true,
            message: "Nginx site disabled; its config was preserved.",
            site
        })
    } catch (error) {
        return sendNginxError(res, error, "Failed to disable Nginx site.")
    }
}

// POST /nginx/validate
// Check the currently installed config tree without writing files or reloading.
// Site create/update requests separately validate their proposed config before
// that config is left deployed.
const validateConfiguration = async (req, res) => {
    try {
        const result = await nginxService.validateConfiguration()
        return res.json({ success: true, ...result })
    } catch (error) {
        return sendNginxError(res, error, "Nginx configuration validation failed.")
    }
}

// POST /nginx/reload
// Validate immediately before asking systemd to reload the Nginx service.
const validateReload = async (req, res) => {
    try {
        const result = await nginxService.validateAndReload()
        return res.json({
            success: true,
            message: "Nginx configuration validated and service reloaded.",
            ...result
        })
    } catch (error) {
        return sendNginxError(res, error, "Failed to validate and reload Nginx.")
    }
}

module.exports = {
    addSite,
    disableSite,
    enableSite,
    listSites,
    nginxStatus,
    siteDetails,
    updateSite,
    validateConfiguration,
    validateReload
}
