const crypto = require("crypto")

const SESSION_COOKIE = "monitor_session"
const OAUTH_STATE_COOKIE = "gh_oauth_state"
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000
const STATE_MAX_AGE_MS = 10 * 60 * 1000

const cookieOptions = maxAge => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge
})

const readCookie = (req, name) => {
    const cookieHeader = req.headers.cookie || ""
    const pair = cookieHeader.split(";").map(part => part.trim())
        .find(part => part.startsWith(`${name}=`))
    if (!pair) return null

    try {
        return decodeURIComponent(pair.slice(name.length + 1))
    } catch {
        return null
    }
}

const getConfigurationError = () => {
    const secret = process.env.AUTH_SESSION_SECRET
    const hasAllowedUser = Boolean(
        process.env.GITHUB_ALLOWED_IDS?.trim() ||
        process.env.GITHUB_ALLOWED_USERS?.trim()
    )

    if (!secret || Buffer.byteLength(secret) < 32) {
        return "AUTH_SESSION_SECRET must be set to a random value of at least 32 bytes."
    }
    if (!hasAllowedUser) {
        return "Set GITHUB_ALLOWED_IDS or GITHUB_ALLOWED_USERS to restrict who can sign in."
    }
    return null
}

const hmac = value => crypto
    .createHmac("sha256", process.env.AUTH_SESSION_SECRET)
    .update(value)
    .digest("base64url")

const safeEqual = (left, right) => {
    const leftBuffer = Buffer.from(left || "")
    const rightBuffer = Buffer.from(right || "")
    return leftBuffer.length === rightBuffer.length &&
        crypto.timingSafeEqual(leftBuffer, rightBuffer)
}

const signOAuthState = state => `${state}.${hmac(`oauth-state:${state}`)}`

const verifyOAuthState = (signedState, state) => {
    if (!signedState || !state) return false
    const [storedState, signature, ...extra] = signedState.split(".")
    return extra.length === 0 && storedState === state &&
        safeEqual(signature, hmac(`oauth-state:${storedState}`))
}

const setOAuthStateCookie = (res, state) => {
    res.cookie(OAUTH_STATE_COOKIE, signOAuthState(state), cookieOptions(STATE_MAX_AGE_MS))
}

const clearOAuthStateCookie = res => {
    res.clearCookie(OAUTH_STATE_COOKIE, cookieOptions())
}

const isAllowedGithubUser = user => {
    const allowedIds = (process.env.GITHUB_ALLOWED_IDS || "")
        .split(",").map(value => value.trim()).filter(Boolean)
    const allowedUsers = (process.env.GITHUB_ALLOWED_USERS || "")
        .split(",").map(value => value.trim().toLowerCase()).filter(Boolean)

    return allowedIds.includes(String(user.id)) ||
        allowedUsers.includes(String(user.login).toLowerCase())
}

const createSession = user => {
    const now = Math.floor(Date.now() / 1000)
    const payload = Buffer.from(JSON.stringify({
        sub: String(user.id),
        login: user.login,
        name: user.name || null,
        avatarUrl: user.avatar_url || null,
        iat: now,
        exp: now + SESSION_MAX_AGE_MS / 1000
    })).toString("base64url")

    return `${payload}.${hmac(`session:${payload}`)}`
}

const verifySession = token => {
    if (!token) return null
    const [payload, signature, ...extra] = token.split(".")
    if (!payload || !signature || extra.length > 0 ||
        !safeEqual(signature, hmac(`session:${payload}`))) return null

    try {
        const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
        if (!session.sub || !session.login || !Number.isFinite(session.exp) || session.exp <= Date.now() / 1000) {
            return null
        }
        return session
    } catch {
        return null
    }
}

const setSessionCookie = (res, user) => {
    res.cookie(SESSION_COOKIE, createSession(user), cookieOptions(SESSION_MAX_AGE_MS))
}

const clearSessionCookie = res => {
    res.clearCookie(SESSION_COOKIE, cookieOptions())
}

const requireAuth = (req, res, next) => {
    const configurationError = getConfigurationError()
    if (configurationError) {
        return res.status(503).json({ success: false, message: "Authentication is not configured." })
    }

    // Browser mutations must come from one of the app's known origins.
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        const origin = req.get("origin")
        const allowedOrigins = new Set([
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "https://monitor.skirill.org"
        ])
        if (origin && !allowedOrigins.has(origin)) {
            return res.status(403).json({ success: false, message: "Request origin is not allowed." })
        }
    }

    const session = verifySession(readCookie(req, SESSION_COOKIE))
    if (!session || !isAllowedGithubUser({ id: session.sub, login: session.login })) {
        clearSessionCookie(res)
        return res.status(401).json({ success: false, message: "Authentication required." })
    }

    req.user = {
        id: session.sub,
        login: session.login,
        name: session.name,
        avatarUrl: session.avatarUrl
    }
    next()
}

module.exports = {
    OAUTH_STATE_COOKIE,
    SESSION_COOKIE,
    readCookie,
    getConfigurationError,
    isAllowedGithubUser,
    setOAuthStateCookie,
    verifyOAuthState,
    clearOAuthStateCookie,
    setSessionCookie,
    clearSessionCookie,
    verifySession,
    requireAuth
}
