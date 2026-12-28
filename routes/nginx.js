const express = require("express")
const { nginxStatus, listSites, siteDetails } = require("../controllers/nginx")

const router = express.Router()

//NGINX routes
router.get("/status", nginxStatus)
router.get("/sites", listSites)
router.get("/sites/:name", siteDetails)

module.exports = router