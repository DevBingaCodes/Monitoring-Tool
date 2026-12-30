require("dotenv").config();
const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured for PostgreSQL access.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  application_name: "skirill-monitor",
});

pool.on("error", error => {
  console.error("Unexpected idle PostgreSQL client error:", error.message);
});

module.exports = pool;
