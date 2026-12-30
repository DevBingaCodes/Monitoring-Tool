const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const {
  readCookie,
  getConfigurationError,
  setOAuthStateCookie,
  verifyOAuthState,
  clearOAuthStateCookie,
  setSessionCookie,
  clearSessionCookie,
  verifySession,
  SESSION_COOKIE,
  OAUTH_STATE_COOKIE,
} = require("../services/auth-session");
const {
  getActiveAccountByProviderId,
  resolveAuthorizedAccount,
} = require("../services/access-accounts");

const GOOGLE_STATE_COOKIE = "googleOAuthState";
const googleCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/system-monitor/v1/auth/google/callback",
  maxAge: 10 * 60 * 1000,
});

const createGoogleOAuthClient = () =>
  new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_CALLBACK_URL,
  );

const googleCallbackError = (res, status, message) => {
  try {
    const loginUrl = new URL("/auth/login", getFrontendRedirectUrl());
    loginUrl.searchParams.set("error", message);
    return res.redirect(302, loginUrl.toString());
  } catch {
    return res.status(status).json({ success: false, message });
  }
};

//Begin Google OpenID Sign-In Flow for an existing admin account
const googleOAuthStart = (req, res) => {
  res.set("Cache-Control", "no-store");
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL } =
    process.env;

  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_CALLBACK_URL) {
    return res
      .status(503)
      .json({ message: "Google sign-in is not configured." });
  }

  const state = crypto.randomBytes(32).toString("hex");
  if (getConfigurationError()) {
    return res
      .status(503)
      .json({ success: false, message: "Authentication is not configured." });
  }

  res.cookie(GOOGLE_STATE_COOKIE, state, googleCookieOptions());
  const url = createGoogleOAuthClient().generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
  });
  return res.redirect(url);
};

//Google Callback
const googleAuthCallback = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const state = req.query.state;
  const savedState = readCookie(req, GOOGLE_STATE_COOKIE);
  res.clearCookie(GOOGLE_STATE_COOKIE, {
    ...googleCookieOptions(),
    maxAge: undefined,
  });

  if (req.query.error) {
    return googleCallbackError(res, 401, "Google authorization was denied.");
  }
  if (
    typeof state !== "string" ||
    !savedState ||
    state !== savedState
  ) {
    return googleCallbackError(
      res,
      403,
      "Google sign-in could not be verified. Please try again.",
    );
  }
  if (typeof req.query.code !== "string") {
    return googleCallbackError(
      res,
      400,
      "Google did not return an authorization code.",
    );
  }

  try {
    if (
      !process.env.GOOGLE_CLIENT_ID ||
      !process.env.GOOGLE_CLIENT_SECRET ||
      !process.env.GOOGLE_CALLBACK_URL ||
      getConfigurationError()
    ) {
      return googleCallbackError(res, 503, "Google sign-in is not configured.");
    }

    const oauthClient = createGoogleOAuthClient();
    const { tokens } = await oauthClient.getToken({
      code: req.query.code,
      redirect_uri: process.env.GOOGLE_CALLBACK_URL,
    });

    if (!tokens.id_token) {
      return googleCallbackError(res, 401, "Google did not return a valid identity.");
    }

    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const googleUser = ticket.getPayload();
    if (
      !googleUser?.sub ||
      !googleUser.email ||
      googleUser.email_verified !== true
    ) {
      return googleCallbackError(res, 401, "A verified Google email is required.");
    }

    const accessAccount = await resolveAuthorizedAccount({
      provider: "google",
      providerUserId: googleUser.sub,
      email: googleUser.email,
      login: googleUser.email,
      name: googleUser.name,
    });
    if (!accessAccount) {
      return googleCallbackError(
        res,
        403,
        "This Google account is not approved for the monitoring tool.",
      );
    }

    const frontendUrl = getFrontendRedirectUrl();
    setSessionCookie(res, {
      id: googleUser.sub,
      provider: "google",
      login: googleUser.email,
      email: googleUser.email,
      name: googleUser.name || googleUser.email,
      avatar_url: googleUser.picture || null,
    });
    return res.redirect(302, frontendUrl);
  } catch (error) {
    console.error("Google OAuth callback failed:", error.message);
    return googleCallbackError(
      res,
      502,
      "Google authentication could not be completed. Please try again.",
    );
  }
};

//GITHUB OAUTH CONFIG
const oauthConfigurationError = () => {
  if (
    !process.env.GITHUB_CLIENT_ID ||
    !process.env.GITHUB_CLIENT_SECRET ||
    !process.env.GITHUB_CALLBACK_URL
  ) {
    return "GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and GITHUB_CALLBACK_URL must be configured.";
  }
  return getConfigurationError();
};

const getFrontendRedirectUrl = () => {
  const configuredUrl =
    process.env.AUTH_FRONTEND_URL ||
    (process.env.NODE_ENV === "production"
      ? "https://monitor.skirill.org"
      : "http://127.0.0.1:5173");
  const allowedOrigins = new Set([
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "https://monitor.skirill.org",
  ]);

  const frontendUrl = new URL(configuredUrl);
  if (!allowedOrigins.has(frontendUrl.origin)) {
    throw new Error("AUTH_FRONTEND_URL must match an allowed frontend origin.");
  }
  return new URL("/", frontendUrl).toString();
};

const githubOauthStart = (req, res) => {
  res.set("Cache-Control", "no-store");
  const configurationError = oauthConfigurationError();
  if (configurationError) {
    return res
      .status(503)
      .json({ success: false, message: "GitHub login is not configured." });
  }

  const state = crypto.randomBytes(32).toString("hex");
  setOAuthStateCookie(res, state);

  const authorizationUrl = new URL("https://github.com/login/oauth/authorize");
  authorizationUrl.search = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: process.env.GITHUB_CALLBACK_URL,
    scope: "read:user",
    state,
  }).toString();

  return res.redirect(302, authorizationUrl.toString());
};

const githubOauthCallback = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { code, state, error } = req.query;
  const savedState = readCookie(req, OAUTH_STATE_COOKIE);
  clearOAuthStateCookie(res);

  if (error) {
    return res
      .status(401)
      .json({ success: false, message: "GitHub authorization was denied." });
  }
  const configurationError = oauthConfigurationError();
  if (configurationError) {
    return res
      .status(503)
      .json({ success: false, message: "GitHub login is not configured." });
  }
  if (
    typeof code !== "string" ||
    typeof state !== "string" ||
    !verifyOAuthState(savedState, state)
  ) {
    return res
      .status(403)
      .json({ success: false, message: "Invalid or expired OAuth state." });
  }

  try {
    const tokenResponse = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: process.env.GITHUB_CALLBACK_URL,
        }),
        signal: AbortSignal.timeout(10000),
      },
    );
    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error(
        "GitHub token exchange failed:",
        tokenData.error || tokenResponse.status,
      );
      return res
        .status(502)
        .json({ success: false, message: "GitHub token exchange failed." });
    }

    const profileResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${tokenData.access_token}`,
        "X-GitHub-Api-Version": "2026-03-10",
        "User-Agent": "monitoring-tool",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!profileResponse.ok) {
      console.error("GitHub profile request failed:", profileResponse.status);
      return res.status(502).json({
        success: false,
        message: "Could not retrieve your GitHub profile.",
      });
    }

    const profile = await profileResponse.json();
    if (!profile.id || !profile.login) {
      return res.status(502).json({
        success: false,
        message: "GitHub returned an incomplete profile.",
      });
    }

    const accessAccount = await resolveAuthorizedAccount({
      provider: "github",
      providerUserId: String(profile.id),
      email: profile.email,
      login: profile.login,
      name: profile.name,
    });
    if (!accessAccount) {
      return res.status(403).json({
        success: false,
        message:
          "This GitHub account is not allowed to access the monitoring tool.",
      });
    }

    // The GitHub access token is used only to read the identity and is not stored.
    const frontendUrl = getFrontendRedirectUrl();
    setSessionCookie(res, profile);
    return res.redirect(302, frontendUrl);
  } catch (err) {
    console.error("GitHub OAuth callback failed:", err.message);
    return res.status(502).json({
      success: false,
      message: "GitHub authentication could not be completed.",
    });
  }
};

const getCurrentUser = async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (getConfigurationError()) {
    return res
      .status(503)
      .json({ success: false, message: "Authentication is not configured." });
  }
  const session = verifySession(readCookie(req, SESSION_COOKIE));
  if (!session) {
    clearSessionCookie(res);
    return res.status(401).json({ success: false, message: "Not signed in." });
  }

  let account;
  try {
    account = await getActiveAccountByProviderId(session.provider || "github", session.sub);
  } catch (error) {
    console.error("Could not load the signed-in access account:", error.message);
    return res.status(503).json({ success: false, message: "Access management is temporarily unavailable." });
  }
  if (!account) {
    clearSessionCookie(res);
    return res.status(401).json({ success: false, message: "Not signed in." });
  }

  return res.json({
    success: true,
    user: {
      id: session.sub,
      provider: session.provider || "github",
      login: session.login,
      email: session.email || null,
      name: session.name,
      avatarUrl: session.avatarUrl,
      role: account.role,
    },
  });
};

const logout = (req, res) => {
  clearSessionCookie(res);
  return res.status(200).json({ success: true, message: "Signed out." });
};

module.exports = {
  googleOAuthStart,
  googleAuthCallback,
  githubOauthStart,
  githubOauthCallback,
  getCurrentUser,
  logout,
};
