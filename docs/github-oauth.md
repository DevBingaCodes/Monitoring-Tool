# GitHub login: backend setup and Postman checks

## Local configuration

Use `.env.example` as a template. If `.env` already exists, add the missing
settings to it rather than replacing your existing Client ID and Client Secret.
Set your GitHub login name (or numeric user ID) in the allowlist, and generate a
session key with `openssl rand -hex 32`. Keep `.env` private; it is ignored by
Git.

For the OAuth App's local callback, use this exact URL:

```text
http://127.0.0.1:3500/system-monitor/v1/auth/github/callback
```

Set the same value in `GITHUB_CALLBACK_URL`. OAuth callback URLs must match
exactly. For production, register and configure:

```text
https://api.monitor.skirill.org/system-monitor/v1/auth/github/callback
```

Use the versioned `/system-monitor/v1/auth` path for OAuth login and callback.

The callback returns to the frontend root after setting the signed session
cookie. In development, open the frontend at `http://127.0.0.1:5173` and use
the API URL `http://127.0.0.1:3500`; keeping the browser on `127.0.0.1` lets it
send the local session cookie to the API. In production, `AUTH_FRONTEND_URL`
defaults to `https://monitor.skirill.org`. The GitHub access token is discarded
after the API retrieves the user.
The session lasts eight hours. Removing a login or ID from the allowlist blocks
that account on its next API request; rotating `AUTH_SESSION_SECRET` invalidates
all existing sessions.

## Start the backend

The backend loads `.env` in development and `.env.production` when
`NODE_ENV=production`. Start it with `npm run dev`, then use the local URLs
below.

## Postman verification

The GitHub approval step is interactive, so start it in a browser:

1. Visit `http://127.0.0.1:3500/system-monitor/v1/auth/github`.
2. Approve the app on GitHub. The API callback sets an HTTP-only
   `monitor_session` cookie and redirects the browser to the frontend Home page.
3. In Postman, add a cookie for host `127.0.0.1`, name `monitor_session`, and
   copy its value from the browser's cookie storage. Do not put the cookie in a
   shared collection or commit it.
4. Send `GET http://127.0.0.1:3500/system-monitor/v1/auth/me` with that cookie;
   expect `200` and the allowed GitHub profile.
5. Send `GET http://127.0.0.1:3500/system-monitor/v1/metrics/vps`; expect `200`.
   Remove the cookie and repeat; expect `401`.
6. Send `POST http://127.0.0.1:3500/system-monitor/v1/auth/logout`, remove the
   cookie from Postman's jar, then call `/system-monitor/v1/auth/me` again; expect `401`.

Other useful checks: `/system-monitor/v1/auth/me` without a cookie returns `401`; an account
outside the allowlist gets `403` at callback; a callback with a changed or
missing `state` gets `403`; a GitHub cancellation returns `401` and creates no
session.

The backend auth guard protects all `/system-monitor/v1` routes except the
public `/system-monitor/v1/auth` flow. The frontend sends the session cookie
with API requests and checks `/system-monitor/v1/auth/me` before showing the dashboard.
`/metrics` remains protected by its separate Prometheus bearer-token setting.
