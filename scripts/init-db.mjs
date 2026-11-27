/**
 * Reconcile PostgreSQL schema and starter data before the app starts.
 *
 * Why: Cloud deploys should not require manual SQL in the Railway dashboard,
 *      and each deploy/restart should pick up committed schema and seed changes.
 * How: Applies idempotent schema and starter-data SQL in one transaction while
 *      holding an advisory lock; stable seed keys update only app-managed rows.
 */
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function resolvePgSsl(connectionString) {
  if (
    /(?:^|[?&])sslmode=disable(?:&|$)/i.test(connectionString) ||
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1") ||
    connectionString.includes(".railway.internal")
  ) {
    return undefined;
  }

  if (/(?:^|[?&])sslmode=require(?:&|$)/i.test(connectionString)) {
    return { rejectUnauthorized: false };
  }

  return { rejectUnauthorized: false };
}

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
    const seedSql = readFileSync(join(root, "db/seed.sql"), "utf8");
    const schemaHash = createHash("sha256").update(schemaSql).digest("hex").slice(0, 16);
    const seedHash = createHash("sha256").update(seedSql).digest("hex").slice(0, 16);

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

    console.log(`[db:init] Upserting starter data (seed-${seedHash})`);
    await client.query(seedSql);
    await client.query(
      `INSERT INTO schema_migrations (version)
       VALUES ($1)
       ON CONFLICT (version) DO NOTHING`,
      [`seed-${seedHash}`],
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
