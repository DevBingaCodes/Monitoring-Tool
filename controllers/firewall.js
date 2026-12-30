const firewallService = require("../services/firewall")

// Keep responses consistent across all six firewall endpoints. The helper
// attaches status codes to expected input, permission, stale-rule, and UFW
// failures; unexpected host errors are logged and returned without internals.
const sendFirewallError = (res, error, fallbackMessage) => {
    const statusCode = error.statusCode || 500
    if (statusCode >= 500) {
        console.error("Firewall request failed:", error.message)
    }

    return res.status(statusCode).json({
        success: false,
        message: statusCode >= 500 ? fallbackMessage : error.message,
        ...(error.details ? { details: error.details } : {})
    })
}

// GET /firewall/status
// Return UFW state, version, logging, default policies, and IPv6 setting.
const firewallStatus = async (req, res) => {
    try {
        const status = await firewallService.getStatus()
        return res.json({ success: true, status })
    } catch (error) {
        return sendFirewallError(res, error, "Failed to inspect UFW status.")
    }
}

// GET /firewall/rules
// Rule IDs are short fingerprints tied to the current numbered listing. A
// stale ID is rejected by the helper instead of deleting a different rule.
const currentRules = async (req, res) => {
    try {
        const result = await firewallService.getRules()
        return res.json({ success: true, ...result })
    } catch (error) {
        return sendFirewallError(res, error, "Failed to list UFW rules.")
    }
}

// GET /firewall/applications
// Return installed UFW profiles and the ports/protocols each profile defines.
const availableProfiles = async (req, res) => {
    try {
        const result = await firewallService.getApplications()
        return res.json({ success: true, ...result })
    } catch (error) {
        return sendFirewallError(res, error, "Failed to list UFW application profiles.")
    }
}

// POST /firewall/rules/preview
// Validate structured rule fields and ask UFW for a dry-run. This endpoint
// never applies a firewall change.
const dryRunProposedRule = async (req, res) => {
    try {
        const preview = await firewallService.previewRule(req.body)
        return res.json({ success: true, preview })
    } catch (error) {
        return sendFirewallError(res, error, "Failed to preview the UFW rule.")
    }
}

// POST /firewall/rules/apply
// Apply one validated inbound allow/limit rule. UFW must already be active;
// this API intentionally does not enable or reset the host firewall.
const applyRule = async (req, res) => {
    try {
        const result = await firewallService.applyRule(req.body)
        console.info("UFW rule applied by dashboard user:", req.user?.login || "unknown", result.rule)
        return res.status(201).json({
            success: true,
            message: "UFW rule applied.",
            result
        })
    } catch (error) {
        return sendFirewallError(res, error, "Failed to apply the UFW rule.")
    }
}

// DELETE /firewall/rules/:id/remove
// The helper re-reads the numbered list and verifies this ID immediately
// before deletion. Potential SSH access rules are protected from dashboard
// deletion to reduce the chance of locking the operator out.
const removeRule = async (req, res) => {
    try {
        const result = await firewallService.removeRule(req.params.id)
        console.info("UFW rule removed by dashboard user:", req.user?.login || "unknown", result.removed)
        return res.json({
            success: true,
            message: "UFW rule removed.",
            result
        })
    } catch (error) {
        return sendFirewallError(res, error, "Failed to remove the UFW rule.")
    }
}

module.exports = {
    applyRule,
    availableProfiles,
    currentRules,
    dryRunProposedRule,
    firewallStatus,
    removeRule
}
