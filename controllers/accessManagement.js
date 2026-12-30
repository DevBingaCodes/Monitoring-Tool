const {
  addAccount: createAccount,
  deactivateAccount,
  listAccounts,
} = require("../services/access-accounts");

const requireAdmin = (req, res) => {
  if (req.user?.role === "admin") return true;
  res.status(403).json({ success: false, message: "Administrator access is required." });
  return false;
};

const getAccounts = async (req, res) => {
  if (!requireAdmin(req, res)) return;
  try {
    return res.json({ success: true, accounts: await listAccounts() });
  } catch (error) {
    console.error("Failed to list access accounts:", error.message);
    return res.status(500).json({ success: false, message: "Could not load access accounts." });
  }
};

const addAccount = async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const provider = typeof req.body?.provider === "string" ? req.body.provider.toLowerCase() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const login = typeof req.body?.login === "string" ? req.body.login.trim() : "";
  const providerUserId = typeof req.body?.providerUserId === "string"
    ? req.body.providerUserId.trim()
    : "";
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const role = req.body?.role === "admin" ? "admin" : "member";

  if (!(["google", "github"].includes(provider))) {
    return res.status(400).json({ success: false, message: "Provider must be google or github." });
  }
  if (email.length > 254 || login.length > 100 || providerUserId.length > 100 || name.length > 200) {
    return res.status(400).json({ success: false, message: "Account details are too long." });
  }
  if (provider === "google") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid Google email address." });
    }
  } else if (!login && !/^\d+$/.test(providerUserId)) {
    return res.status(400).json({ success: false, message: "Enter a GitHub username or numeric user ID." });
  }

  try {
    const result = await createAccount({
      provider,
      providerUserId: providerUserId || null,
      email: email || null,
      login: login || null,
      name: name || null,
      role,
      createdBy: req.user.accessAccountId,
    });
    if (result.conflict) {
      return res.status(409).json({ success: false, message: "That provider identity is already assigned to another account." });
    }
    if (result.lastAdmin) {
      return res.status(409).json({ success: false, message: "The last active administrator cannot be demoted." });
    }
    return res.status(201).json({ success: true, account: result.account });
  } catch (error) {
    console.error("Failed to add access account:", error.message);
    return res.status(500).json({ success: false, message: "Could not save the access account." });
  }
};

const removeAccount = async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const id = req.params.id;
  if (!/^\d+$/.test(id)) {
    return res.status(400).json({ success: false, message: "Account ID must be numeric." });
  }

  try {
    const result = await deactivateAccount(id, req.user.accessAccountId);
    if (result.notFound) {
      return res.status(404).json({ success: false, message: "Access account was not found." });
    }
    if (result.lastAdmin) {
      return res.status(409).json({ success: false, message: "The last active administrator cannot be removed." });
    }
    return res.json({ success: true, account: result.account });
  } catch (error) {
    console.error("Failed to remove access account:", error.message);
    return res.status(500).json({ success: false, message: "Could not remove the access account." });
  }
};

module.exports = { getAccounts, addAccount, removeAccount };
