const express = require("express")
const {
    nginxStatus,
    listSites,
    siteDetails,
    addSite,
    updateSite,
    enableSite,
    disableSite,
    validateConfiguration,
    validateReload
} = require("../controllers/nginx")

const router = express.Router()

//NGINX routes
router.get("/status", nginxStatus)
router.get("/sites", listSites)
router.get("/sites/:name", siteDetails)
router.post("/sites/add", addSite)
router.put("/sites/:name/update", updateSite)
router.post("/sites/:name/enable", enableSite)
router.delete("/sites/:name/disable", disableSite)
router.post("/validate", validateConfiguration)
router.post("/reload", validateReload)

module.exports = router
