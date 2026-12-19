const express = require("express");
const {
  githubOauthStart,
  githubOauthCallback,
  getCurrentUser,
  logout,
} = require("../controllers/auth");

const router = express.Router();

//Routes
router.get("/github", githubOauthStart);
router.get("/github/callback", githubOauthCallback);
router.get("/me", getCurrentUser);
router.post("/logout", logout);

module.exports = router;
