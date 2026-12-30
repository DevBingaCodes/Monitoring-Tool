const express = require("express")
const {
  firewallStatus,
  currentRules,
  availableProfiles,
  dryRunProposedRule,
  applyRule,
  removeRule
} = require("../controllers/firewall")

const router = express.Router()

router.get("/status", firewallStatus)
router.get("/rules", currentRules)
router.get("/applications", availableProfiles)
router.post("/rules/preview", dryRunProposedRule)
router.post("/rules/apply", applyRule)
router.delete("/rules/:id/remove", removeRule)

module.exports = router
