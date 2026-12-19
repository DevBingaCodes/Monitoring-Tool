const crypto = require("crypto")
const {
    readCookie,
    getConfigurationError,
    isAllowedGithubUser,
    setOAuthStateCookie,
    verifyOAuthState,
    clearOAuthStateCookie,
    setSessionCookie,
    clearSessionCookie,
    verifySession,
    SESSION_COOKIE,
    OAUTH_STATE_COOKIE
} = require("../services/auth-session")

const oauthConfigurationError = () => {
    if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET || !process.env.GITHUB_CALLBACK_URL) {
        return "GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and GITHUB_CALLBACK_URL must be configured."
    }
    return getConfigurationError()
}

const getFrontendRedirectUrl = () => {
    const configuredUrl = process.env.AUTH_FRONTEND_URL || (
        process.env.NODE_ENV === "production"
            ? "https://monitor.skirill.org"
            : "http://127.0.0.1:5173"
    )
    const allowedOrigins = new Set([
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "https://monitor.skirill.org"
    ])

    const frontendUrl = new URL(configuredUrl)
    if (!allowedOrigins.has(frontendUrl.origin)) {
        throw new Error("AUTH_FRONTEND_URL must match an allowed frontend origin.")
    }
    return new URL("/", frontendUrl).toString()
}

const githubOauthStart = (req, res) => {
    res.set("Cache-Control", "no-store")
    const configurationError = oauthConfigurationError()
    if (configurationError) {
        return res.status(503).json({ success: false, message: "GitHub login is not configured." })
    }

    const state = crypto.randomBytes(32).toString("hex")
    setOAuthStateCookie(res, state)

    const authorizationUrl = new URL("https://github.com/login/oauth/authorize")
    authorizationUrl.search = new URLSearchParams({
        client_id: process.env.GITHUB_CLIENT_ID,
        redirect_uri: process.env.GITHUB_CALLBACK_URL,
        scope: "read:user",
        state
    }).toString()

    return res.redirect(302, authorizationUrl.toString())
}

const githubOauthCallback = async (req, res) => {
    res.set("Cache-Control", "no-store")
    const { code, state, error } = req.query
    const savedState = readCookie(req, OAUTH_STATE_COOKIE)
    clearOAuthStateCookie(res)

    if (error) {
        return res.status(401).json({ success: false, message: "GitHub authorization was denied." })
    }
    const configurationError = oauthConfigurationError()
    if (configurationError) {
        return res.status(503).json({ success: false, message: "GitHub login is not configured." })
    }
    if (typeof code !== "string" || typeof state !== "string" ||
        !verifyOAuthState(savedState, state)) {
        return res.status(403).json({ success: false, message: "Invalid or expired OAuth state." })
    }

    try {
        const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                client_id: process.env.GITHUB_CLIENT_ID,
                client_secret: process.env.GITHUB_CLIENT_SECRET,
                code,
                redirect_uri: process.env.GITHUB_CALLBACK_URL
            }),
            signal: AbortSignal.timeout(10000)
        })
        const tokenData = await tokenResponse.json()

        if (!tokenResponse.ok || !tokenData.access_token) {
            console.error("GitHub token exchange failed:", tokenData.error || tokenResponse.status)
            return res.status(502).json({ success: false, message: "GitHub token exchange failed." })
        }

        const profileResponse = await fetch("https://api.github.com/user", {
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${tokenData.access_token}`,
                "X-GitHub-Api-Version": "2026-03-10",
                "User-Agent": "monitoring-tool"
            },
            signal: AbortSignal.timeout(10000)
        })

        if (!profileResponse.ok) {
            console.error("GitHub profile request failed:", profileResponse.status)
            return res.status(502).json({ success: false, message: "Could not retrieve your GitHub profile." })
        }

        const profile = await profileResponse.json()
        if (!profile.id || !profile.login) {
            return res.status(502).json({ success: false, message: "GitHub returned an incomplete profile." })
        }

        if (!isAllowedGithubUser(profile)) {
            return res.status(403).json({ success: false, message: "This GitHub account is not allowed to access the monitoring tool." })
        }

        // The GitHub access token is used only to read the identity and is not stored.
        const frontendUrl = getFrontendRedirectUrl()
        setSessionCookie(res, profile)
        return res.redirect(302, frontendUrl)
    } catch (err) {
        console.error("GitHub OAuth callback failed:", err.message)
        return res.status(502).json({ success: false, message: "GitHub authentication could not be completed." })
    }
}

const getCurrentUser = (req, res) => {
    res.set("Cache-Control", "no-store")
    if (getConfigurationError()) {
        return res.status(503).json({ success: false, message: "Authentication is not configured." })
    }
    const session = verifySession(readCookie(req, SESSION_COOKIE))
    if (!session || !isAllowedGithubUser({ id: session.sub, login: session.login })) {
        clearSessionCookie(res)
        return res.status(401).json({ success: false, message: "Not signed in." })
    }

    return res.json({
        success: true,
        user: {
            id: session.sub,
            login: session.login,
            name: session.name,
            avatarUrl: session.avatarUrl
        }
    })
}

const logout = (req, res) => {
    clearSessionCookie(res)
    return res.status(200).json({ success: true, message: "Signed out." })
}

module.exports = { githubOauthStart, githubOauthCallback, getCurrentUser, logout }
