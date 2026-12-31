/**
 * Reconcile PostgreSQL schema before the app starts.
 *
 * Why: Cloud deploys should not require manual SQL in the Railway dashboard,
 *      and each deploy/restart should pick up committed schema changes.
 * How: Applies idempotent schema SQL in one transaction while holding an
 *      advisory lock.
 */
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import pg from "pg";

import { resolvePgSsl } from "../lib/tls-policy.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  return new pg.Pool({
    connectionString,
    ssl: resolvePgSsl(connectionString),
  });
}

async function main() {
  const pool = createPool();
  const client = await pool.connect();

  try {
    const schemaSql = readFileSync(join(root, "db/schema.sql"), "utf8");
    const schemaHash = createHash("sha256").update(schemaSql).digest("hex").slice(0, 16);

    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [73134011]);

    console.log(`[db:init] Reconciling schema (schema-${schemaHash})`);
    await client.query(schemaSql);
    await client.query(
      `INSERT INTO schema_migrations (version)
       VALUES ($1)
       ON CONFLICT (version) DO NOTHING`,
      [`schema-${schemaHash}`],
    );

    await client.query("COMMIT");
    console.log("[db:init] Database ready");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error("[db:init] Failed:", error);
  process.exit(1);
});
