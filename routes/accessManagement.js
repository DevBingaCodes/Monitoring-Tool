const express = require("express");
const {
  getAccounts,
  addAccount,
  removeAccount,
} = require("../controllers/accessManagement");

const router = express.Router();

router.get("/accounts", getAccounts);
router.post("/accounts", addAccount);
router.delete("/accounts/:id", removeAccount);

module.exports = router;
