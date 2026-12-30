const express = require("express");
const {
  githubOauthStart,
  githubOauthCallback,
  googleOAuthStart,
  googleAuthCallback,
  getCurrentUser,
  logout,
} = require("../controllers/auth");

const router = express.Router();

//Routes
router.get("/github", githubOauthStart);
router.get("/github/callback", githubOauthCallback);
router.get("/me", getCurrentUser);
router.post("/logout", logout);

//Google OAuth Routes
router.get("/google", googleOAuthStart);
router.get("/google/callback", googleAuthCallback);


module.exports = router;
