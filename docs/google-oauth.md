# Google login

Google login uses the same signed, HTTP-only `monitor_session` cookie as GitHub.
Google must return a verified email, and the backend checks the identity against
the PostgreSQL `access_accounts` registry before issuing a session. The API
checks that registry on every request, so deactivating an account takes effect
immediately. GitHub identities use their stable numeric provider ID after the
first login; a GitHub login name can be used when an admin adds the account.

## Configure Google OAuth

Create a Google OAuth client with the application type **Web application**.
Add these exact authorized redirect URIs, as appropriate for the environment:

```text
http://127.0.0.1:3500/system-monitor/v1/auth/google/callback
https://api.monitor.skirill.org/system-monitor/v1/auth/google/callback
```

Set the client ID, client secret, callback URL, and approved email addresses in
the API environment:

```dotenv
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALLBACK_URL=https://api.monitor.skirill.org/system-monitor/v1/auth/google/callback
DATABASE_URL=...
```

Use the local callback URL for local development. Configure `DATABASE_URL` with
the Neon connection string. The existing access tables should contain
`allanbinga73@gmail.com` as an administrator; further accounts are managed in the app. Add
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, and
`DATABASE_URL` as GitHub Actions secrets for production. The deploy workflow
writes them to the protected server environment file.

The frontend **Continue with Google** button starts OAuth at
`/system-monitor/v1/auth/google`. On success, the API verifies Google's ID
token and verified email, checks the provider identity in PostgreSQL, sets the
session cookie, and redirects to the frontend. An account absent from the
registry or marked inactive receives no session.

Access management is restricted to database accounts with the `admin` role.
The existing database must contain at least one active account with the
`admin` role before the access management screen can be used.
