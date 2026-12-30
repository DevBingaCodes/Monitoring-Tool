const pool = require("../config/db");

const resolveAuthorizedAccount = async identity => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT id, provider, provider_user_id, email, login, display_name, role, is_active
       FROM access_accounts
       WHERE provider = $1 AND is_active = TRUE AND (
         provider_user_id = $2 OR (
           provider_user_id IS NULL AND (
             ($3::text IS NOT NULL AND LOWER(email) = LOWER($3)) OR
             ($4::text IS NOT NULL AND LOWER(login) = LOWER($4))
           )
         )
       )
       ORDER BY (provider_user_id = $2) DESC
       LIMIT 1
       FOR UPDATE`,
      [identity.provider, identity.providerUserId, identity.email || null, identity.login || null],
    );
    const account = result.rows[0];
    if (!account) {
      await client.query("ROLLBACK");
      return null;
    }

    const updated = await client.query(
      `UPDATE access_accounts
       SET provider_user_id = COALESCE(provider_user_id, $2),
           email = COALESCE($3, email),
           login = COALESCE($4, login),
           display_name = COALESCE($5, display_name),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, provider, provider_user_id, email, login, display_name, role, is_active`,
      [account.id, identity.providerUserId, identity.email || null, identity.login || null, identity.name || null],
    );
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") return null;
    throw error;
  } finally {
    client.release();
  }
};

const getActiveAccountByProviderId = async (provider, providerUserId) => {
  const result = await pool.query(
    `SELECT id, provider, provider_user_id, email, login, display_name, role, is_active
     FROM access_accounts
     WHERE provider = $1 AND provider_user_id = $2 AND is_active = TRUE`,
    [provider, String(providerUserId)],
  );
  return result.rows[0] || null;
};

const accountView = account => ({
  id: String(account.id),
  provider: account.provider,
  providerUserId: account.provider_user_id,
  email: account.email,
  login: account.login,
  name: account.display_name,
  role: account.role,
  isActive: account.is_active,
  createdAt: account.created_at,
});

const listAccounts = async () => {
  const result = await pool.query(
    `SELECT id, provider, provider_user_id, email, login, display_name, role, is_active, created_at
     FROM access_accounts
     ORDER BY is_active DESC, provider ASC, COALESCE(email, login, provider_user_id) ASC`,
  );
  return result.rows.map(accountView);
};

const addAccount = async ({ provider, providerUserId, email, login, name, role, createdBy }) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('access-accounts-admins'))");
    const existing = await client.query(
      `SELECT id, provider_user_id FROM access_accounts
       WHERE provider = $1 AND (
         ($2::text IS NOT NULL AND provider_user_id = $2) OR
         ($3::text IS NOT NULL AND LOWER(email) = LOWER($3)) OR
         ($4::text IS NOT NULL AND LOWER(login) = LOWER($4))
       )
       LIMIT 1 FOR UPDATE`,
      [provider, providerUserId || null, email || null, login || null],
    );

    let result;
    if (existing.rows[0]) {
      const account = existing.rows[0];
      if (account.provider_user_id && providerUserId && account.provider_user_id !== providerUserId) {
        await client.query("ROLLBACK");
        return { conflict: true };
      }
      if (role !== "admin") {
        const roleResult = await client.query(
          "SELECT role, is_active FROM access_accounts WHERE id = $1",
          [account.id],
        );
        const current = roleResult.rows[0];
        if (current?.role === "admin" && current.is_active) {
          const countResult = await client.query(
            "SELECT COUNT(*)::int AS count FROM access_accounts WHERE role = 'admin' AND is_active = TRUE",
          );
          if (countResult.rows[0].count <= 1) {
            await client.query("ROLLBACK");
            return { lastAdmin: true };
          }
        }
      }
      result = await client.query(
        `UPDATE access_accounts
         SET provider_user_id = COALESCE(provider_user_id, $2),
             email = COALESCE($3, email), login = COALESCE($4, login),
             display_name = COALESCE($5, display_name), role = $6,
             is_active = TRUE, updated_at = NOW()
         WHERE id = $1
         RETURNING id, provider, provider_user_id, email, login, display_name, role, is_active, created_at`,
        [account.id, providerUserId || null, email || null, login || null, name || null, role],
      );
    } else {
      result = await client.query(
        `INSERT INTO access_accounts (provider, provider_user_id, email, login, display_name, role, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, provider, provider_user_id, email, login, display_name, role, is_active, created_at`,
        [provider, providerUserId || null, email || null, login || null, name || null, role, createdBy],
      );
    }
    await client.query("COMMIT");
    return { account: accountView(result.rows[0]) };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") return { conflict: true };
    throw error;
  } finally {
    client.release();
  }
};

const deactivateAccount = async (id, actorId) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('access-accounts-admins'))");
    const targetResult = await client.query(
      "SELECT id, role, is_active FROM access_accounts WHERE id = $1 FOR UPDATE",
      [id],
    );
    const target = targetResult.rows[0];
    if (!target) {
      await client.query("ROLLBACK");
      return { notFound: true };
    }
    if (target.role === "admin" && target.is_active) {
      const countResult = await client.query(
        "SELECT COUNT(*)::int AS count FROM access_accounts WHERE role = 'admin' AND is_active = TRUE",
      );
      if (countResult.rows[0].count <= 1) {
        await client.query("ROLLBACK");
        return { lastAdmin: true };
      }
    }

    const result = await client.query(
      `UPDATE access_accounts SET is_active = FALSE, updated_at = NOW()
       WHERE id = $1
       RETURNING id, provider, provider_user_id, email, login, display_name, role, is_active, created_at`,
      [id],
    );
    await client.query("COMMIT");
    return { account: accountView(result.rows[0]), actorId: String(actorId) };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  resolveAuthorizedAccount,
  getActiveAccountByProviderId,
  listAccounts,
  addAccount,
  deactivateAccount,
};
