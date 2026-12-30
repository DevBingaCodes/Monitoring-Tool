# Monitoring Tool

A self-hosted dashboard for checking and managing a Linux VPS. The project has a React frontend, an Express API, and a Prometheus scrape endpoint. The API reads host, PM2, and Docker state from the machine where it runs, so it is intended to run on the server being monitored (or in a container with access to that server's Docker socket and PM2 data).

## Screenshots

### Dashboard

<img src="./Screenshot%202026-12-19%20034919.png" alt="Monitoring dashboard showing server health, CPU, memory, disk, and active applications" width="100%">

### Docker containers

<img src="./Screenshot%202026-12-19%20034948.png" alt="Docker container list with running state, image, exposed ports, and actions" width="100%">

### Container details

<img src="./Screenshot%202026-12-19%20035021.png" alt="Docker container details drawer with configuration, metrics, logs, and networking tabs" width="100%">

## What it does

- Shows VPS CPU, memory, disk, network, uptime, and operating-system information.
- Lists PM2 applications and their status, resource use, uptime, restart count, and logs; supports starting, stopping, restarting, and deleting PM2 applications.
- Lists Docker containers, shows container details and logs, and supports start, stop, and restart actions.
- Discovers PostgreSQL, MySQL, and MongoDB services running on the host or in Docker.
- Signs users in with GitHub or Google OAuth. API access is restricted to accounts in the matching configured allowlist.
- Exposes API and host metrics in Prometheus format at `/metrics`.

The Alerts and Logs frontend pages are currently placeholders. MariaDB and Redis discovery modules are also present but not implemented yet.

## Project layout

```text
controllers/       Express handlers for auth, metrics, PM2, Docker, and databases
routes/            Versioned API route definitions
services/          Authentication, Prometheus collection, PM2, log, and database helpers
frontend/          React + Vite dashboard
docs/              OAuth and Prometheus setup notes
.github/workflows/ GitHub Actions deployment workflow
```

## Requirements

- Node.js and npm (the production VPS workflow currently selects Node `26.13.0`; the Docker images use Node 22).
- A Linux host for full system monitoring. The PM2 and Docker views require access to the host PM2 daemon/data and Docker socket.
- A GitHub OAuth App for sign-in.
- A Google OAuth client for Google sign-in (optional if only GitHub will be used).

## Run locally

### 1. Configure the API

From the repository root, create a private `.env` from the example:

```sh
cp .env.example .env
```

Set the GitHub OAuth App client ID and secret, your GitHub login (or numeric user ID) in the allowlist, and a session signing secret. Generate a suitable session secret with:

```sh
openssl rand -hex 32
```

For local OAuth, set the OAuth App's **Authorization callback URL** and `GITHUB_CALLBACK_URL` to this exact URL:

```text
http://127.0.0.1:3500/system-monitor/v1/auth/github/callback
```

The callback must match the URL sent by the API. Keep `.env` private; it is ignored by Git. More detail is in [docs/github-oauth.md](docs/github-oauth.md).

Install dependencies and start the API:

```sh
npm ci
npm run dev
```

The API listens on port `3500` by default.

### 2. Configure and run the frontend

In another terminal:

```sh
cd frontend
cp .env.example .env
npm ci
npm run dev -- --host 127.0.0.1
```

The frontend's `VITE_BACKEND_ENDPOINT` should be the API base including the version prefix:

```text
http://127.0.0.1:3500/system-monitor/v1
```

Open the Vite URL (normally `http://127.0.0.1:5173`) and choose an enabled provider. Use `127.0.0.1` consistently during local sign-in; mixing it with `localhost` changes the browser origin and can interfere with cookies. Google setup details are in [docs/google-oauth.md](docs/google-oauth.md).

## API

All application API routes are versioned under `/system-monitor/v1`. Auth routes are public so a user can start OAuth and check their session; the other versioned routes require a valid session.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/system-monitor/v1/auth/github` | Start GitHub OAuth login |
| `GET` | `/system-monitor/v1/auth/github/callback` | OAuth callback (register this with GitHub) |
| `GET` | `/system-monitor/v1/auth/google` | Start Google OAuth login |
| `GET` | `/system-monitor/v1/auth/google/callback` | OAuth callback (register this with Google) |
| `GET` | `/system-monitor/v1/auth/me` | Get the current signed-in user |
| `POST` | `/system-monitor/v1/auth/logout` | Clear the session cookie |
| `GET` | `/system-monitor/v1/access/accounts` | List access accounts (admin only) |
| `POST` | `/system-monitor/v1/access/accounts` | Add or reactivate an access account (admin only) |
| `DELETE` | `/system-monitor/v1/access/accounts/:id` | Deactivate an access account (admin only) |
| `GET` | `/system-monitor/v1/metrics/vps` | Current VPS metrics for the dashboard |
| `GET` | `/system-monitor/v1/metrics/apps` | PM2 process list and metrics |
| `GET` | `/system-monitor/v1/pm2/apps/:name/details` | PM2 application details and recent logs |
| `POST` | `/system-monitor/v1/pm2/apps/:name/start` | Start a PM2 application |
| `POST` | `/system-monitor/v1/pm2/apps/:name/stop` | Stop a PM2 application |
| `POST` | `/system-monitor/v1/pm2/apps/:name/restart` | Restart a PM2 application |
| `DELETE` | `/system-monitor/v1/pm2/apps/:name/delete` | Remove a PM2 application from PM2 |
| `GET` | `/system-monitor/v1/docker/apps` | List Docker containers |
| `GET` | `/system-monitor/v1/docker/container/:id` | Container details and current resource metrics |
| `GET` | `/system-monitor/v1/docker/container/:id/logs` | Recent container logs |
| `POST` | `/system-monitor/v1/docker/container/:id/start` | Start a container |
| `POST` | `/system-monitor/v1/docker/container/:id/stop` | Stop a container |
| `POST` | `/system-monitor/v1/docker/container/:id/restart` | Restart a container |
| `GET` | `/system-monitor/v1/db/databases` | Discover supported host and Docker database services |
| `GET` | `/system-monitor/v1/logs/sources` | Discover system, Nginx, Docker, PM2, and database log targets |
| `GET` | `/system-monitor/v1/logs?source=...&target=...&stream=...&limit=...&since=...` | Fetch a bounded log snapshot from a selected source |
| `GET` | `/system-monitor/v1/nginx/status` | Nginx installation and service status |
| `GET` | `/system-monitor/v1/nginx/sites` | List Nginx sites and their enabled state |
| `GET` | `/system-monitor/v1/nginx/sites/:name` | Read one Nginx site's config and details |
| `POST` | `/system-monitor/v1/nginx/sites/add` | Create, validate, enable, and reload a managed site |
| `PUT` | `/system-monitor/v1/nginx/sites/:name/update` | Update a manager-owned site config |
| `POST` | `/system-monitor/v1/nginx/sites/:name/enable` | Enable a preserved site and reload Nginx |
| `DELETE` | `/system-monitor/v1/nginx/sites/:name/disable` | Disable a site while preserving its config |
| `POST` | `/system-monitor/v1/nginx/validate` | Validate the currently installed Nginx config |
| `POST` | `/system-monitor/v1/nginx/reload` | Validate and reload Nginx |
| `GET` | `/system-monitor/v1/firewall/status` | UFW state, version, logging, default policies, and IPv6 setting |
| `GET` | `/system-monitor/v1/firewall/rules` | Normalized current UFW rules |
| `GET` | `/system-monitor/v1/firewall/applications` | Installed UFW profiles and their ports |
| `POST` | `/system-monitor/v1/firewall/rules/preview` | Validate and dry-run one proposed inbound rule |
| `POST` | `/system-monitor/v1/firewall/rules/apply` | Apply one allow or limit rule while UFW is active |
| `DELETE` | `/system-monitor/v1/firewall/rules/:id/remove` | Remove a refreshed, identified rule (protects SSH allow rules) |

The log API returns normalized entries with a source, target, stream, timestamp when available, and message. `source` can be `system`, `nginx`, `docker`, `pm2`, or `database`. `target` values come from `/logs/sources`; the default limit is 200 entries and the maximum is 1000. System journal and Docker-backed requests support `since` as an ISO timestamp.

Nginx site creation and updates accept structured JSON with `name` (creation only), `domains` (array), `ports` (array of numbers), `upstream` (HTTP or HTTPS origin), and optional `tls: { enabled, certificate, certificateKey }`. The manager generates a limited reverse-proxy server block; it does not accept arbitrary Nginx directives. Site changes are validated before reload and are rolled back if validation or reload fails. Disabling a site preserves its available config, and the enable endpoint can restore it.

Nginx management keeps the API running as its normal PM2 user. That user needs write and execute access on the configured `sites-available` and `sites-enabled` directories because site changes are written as files and symlinks. On Ubuntu, grant access to only those two directories with ACLs (replace `PM2_USER` with the account that owns the PM2 process):

```sh
sudo setfacl -m u:PM2_USER:rwx /etc/nginx/sites-available /etc/nginx/sites-enabled
```

The API also needs to run `nginx -t` and reload the Nginx systemd unit. If the PM2 user is not already authorized to do that, enable the optional non-interactive sudo mode with `NGINX_USE_SUDO=true`, and set `NGINX_BIN`, `SYSTEMCTL_BIN`, and `NGINX_SYSTEMD_UNIT` to the exact paths and unit used in the sudoers rule. Add a rule using `visudo -f /etc/sudoers.d/monitoring-tool-nginx`, replacing the username and verifying the executable paths with `command -v nginx` and `command -v systemctl`:

```sudoers
PM2_USER ALL=(root) NOPASSWD: /usr/sbin/nginx -t, /usr/bin/systemctl reload nginx.service
```

The backend invokes only those fixed commands through `sudo -n`; it does not grant the PM2 user general root access. Confirm the rule with `sudo -l -U PM2_USER`, then restart the PM2 app so it reads `NGINX_USE_SUDO=true`. Do not use `chmod 777` on Nginx directories.

Firewall management uses the six `/firewall` endpoints above. Rules are submitted as structured JSON rather than shell strings. The first release only creates incoming `allow` and `limit` rules; it does not enable, disable, reset UFW, or change default policies. The helper also refuses to remove an allow/limit rule that appears to cover an effective SSH port. Review the proposed command with the preview endpoint before applying it.

For a port rule, both preview and apply accept this body:

```json
{
  "action": "allow",
  "direction": "in",
  "protocol": "tcp",
  "port": "443",
  "source": "203.0.113.0/24",
  "comment": "HTTPS from office"
}
```

`source` is optional and may be an IPv4/IPv6 address or CIDR range. `port` may be one port or an ordered range such as `8000:8100`. Alternatively, send a `profile` name returned by `/firewall/applications` instead of `port` and `protocol`; profile rules currently support `allow` only. The rule-list `id` is a short fingerprint for the current UFW listing, so clients should refresh the list before asking to remove a rule.

The helper uses the system Python interpreter at `/usr/bin/python3` and expects UFW at `/usr/sbin/ufw`. Check both paths on the VPS before installing it. For production, install the self-contained helper outside the writable application directory and permit only that exact helper in sudoers. Replace `PM2_USER` with the account that runs the API:

```sh
sudo install -o root -g root -m 0755 scripts/monitoring-ufw-helper.py /usr/local/libexec/monitoring-ufw-helper
sudo visudo -f /etc/sudoers.d/monitoring-tool-ufw
```

Add this one command rule to the sudoers file:

```sudoers
PM2_USER ALL=(root) NOPASSWD: /usr/local/libexec/monitoring-ufw-helper
```

Then set `UFW_HELPER_PATH=/usr/local/libexec/monitoring-ufw-helper` and `UFW_USE_SUDO=true` in the API environment, and restart PM2. Do not grant `sudo /usr/sbin/ufw *`; the helper is the allowlisted boundary and validates its input again while running as root. The helper currently expects UFW at `/usr/sbin/ufw`.

`GET /metrics` is the separate Prometheus scrape endpoint. It is outside the versioned application API and is protected by `PROMETHEUS_METRICS_TOKEN` when that variable is set. See [docs/prometheus.md](docs/prometheus.md) for the scrape configuration and metric names.

## Environment variables

The API loads `.env` at startup. `.env.example` lists the local settings.

| Variable | Required | Description |
| --- | --- | --- |
| `GITHUB_CLIENT_ID` | Yes | GitHub OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | Yes | GitHub OAuth App client secret |
| `GITHUB_CALLBACK_URL` | Yes | Exact callback URL registered with the OAuth App |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret |
| `GOOGLE_CALLBACK_URL` | No | Exact Google OAuth callback URL |
| `AUTH_SESSION_SECRET` | Yes | Random session signing secret, at least 32 bytes |
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string used for the access account registry |
| `AUTH_FRONTEND_URL` | No | Frontend origin to redirect to after successful login; defaults to the local frontend in development and `https://monitor.skirill.org` in production |
| `PORT` | No | API listen port; defaults to `3500` |
| `PROMETHEUS_METRICS_TOKEN` | No | Bearer token required by `GET /metrics` when configured |
| `HOST_PM2_HOME` | No | Host PM2 data directory when the API runs in a container |
| `PM2_HOME` | No | PM2 data directory visible to the API process |
| `NGINX_BIN` | No | Nginx executable; defaults to `nginx` in `PATH` |
| `NGINX_SYSTEMD_UNIT` | No | Nginx systemd unit; defaults to `nginx.service` |
| `NGINX_USE_SUDO` | No | Set to `true` to run only `nginx -t` and the configured systemd reload through non-interactive sudo; requires exact sudoers entries |

The access registry is stored in PostgreSQL. Sign in with the administrator
account you added to the existing tables, then add GitHub or other Google
identities from the access management screen. OAuth provider credentials and
`DATABASE_URL` must be configured in the API environment; approved users are
stored in PostgreSQL rather than `.env`.
| `SUDO_BIN` | No | Sudo executable used when `NGINX_USE_SUDO=true`; defaults to `sudo` in `PATH` |
| `NGINX_SITES_AVAILABLE_DIR` | No | Available-site config directory; defaults to `/etc/nginx/sites-available` |
| `NGINX_SITES_ENABLED_DIR` | No | Enabled-site symlink directory; defaults to `/etc/nginx/sites-enabled` |
| `UFW_HELPER_PATH` | No | Absolute path to the installed UFW helper; defaults to the repository helper for local development |
| `UFW_USE_SUDO` | No | Set to `true` to invoke the root-owned helper non-interactively through sudo |
| `UFW_PYTHON_BIN` | No | Python 3 executable for local helper execution; defaults to `/usr/bin/python3` |
| `SUDO_BIN` | No | Sudo executable used when `UFW_USE_SUDO=true`; defaults to `/usr/bin/sudo` |
| `DOCKER_SOCKET` | No | Docker socket path; defaults to `/var/run/docker.sock` |
| `NGINX_ACCESS_LOG_PATH` | No | Nginx access log path; defaults to `/var/log/nginx/access.log` |
| `NGINX_ERROR_LOG_PATH` | No | Nginx error log path; defaults to `/var/log/nginx/error.log` |
| `JOURNALCTL_BIN` | No | `journalctl` executable path; defaults to `journalctl` in `PATH` |
| `SYSTEMCTL_BIN` | No | `systemctl` executable path; defaults to `systemctl` in `PATH` |

\* Configure at least one allowlist variable. Usernames are case-insensitive; IDs are stable if a GitHub login changes.

The frontend build uses `VITE_BACKEND_ENDPOINT`, which must include `/system-monitor/v1`. For example: `https://api.monitor.skirill.org/system-monitor/v1`.

## Docker Compose

The repository includes a Compose setup for the API and frontend:

```sh
docker compose up --build
```

It binds the host Docker socket and PM2 data directory into the API container so the dashboard can inspect the host. The frontend is published on port `5173`. Compose does not automatically pass the root `.env` into the backend container; to use OAuth with Compose, add `env_file: .env` to the `backend` service in `docker-compose.yml`. Local development with `npm run dev` loads the root `.env` directly.

## Deployment

The GitHub Actions workflow in `.github/workflows/actions.yml` deploys the API to the VPS when changes are pushed to `master`. It writes the OAuth/session variables to a protected file at `/home/binga/app-configs/Monitoring-Tool.env`, links that file into the app directory as `.env`, installs production dependencies, and starts or restarts the API with PM2 behind Nginx and HTTPS.

Configure these repository Actions secrets:

- `SSH_KEY`, `SSH_USER`, `SSH_HOST`
- `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_CALLBACK_URL`, `OAUTH_ALLOWED_USERS`
- `AUTH_SESSION_SECRET`

For production, set the OAuth callback secret and the GitHub OAuth App callback URL to:

```text
https://api.monitor.skirill.org/system-monitor/v1/auth/github/callback
```

The frontend is built separately; set its `VITE_BACKEND_ENDPOINT` to the production API base. Keep any VPS-only settings such as the Prometheus token in the protected server configuration. Deployment and OAuth details are in [docs/github-oauth.md](docs/github-oauth.md) and [docs/prometheus.md](docs/prometheus.md).

## Useful scripts

From the repository root:

```sh
npm run dev       # Run the API with nodemon
npm start         # Run the API in production mode
```

From `frontend/`:

```sh
npm run dev       # Start the Vite development server
npm run build     # Create a production frontend build
npm run lint      # Run ESLint
```
