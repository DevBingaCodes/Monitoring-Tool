const express = require("express")
const { fetchLogs, listLogSources } = require("../controllers/logs")

const router = express.Router()

// Discover the available log providers and their targets.
router.get("/sources", listLogSources)

// Fetch a bounded snapshot from one selected source and target.
router.get("/", fetchLogs)

module.exports = router
