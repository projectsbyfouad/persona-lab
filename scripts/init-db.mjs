/**
 * Apply PostgreSQL schema and seed data before the app starts on Railway.
 *
 * Why: Cloud deploys should not require manual SQL in the Railway dashboard,
 *      and container restarts should not re-run DDL when the schema has not changed.
 * How: Computes a SHA-256 version identifier for db/schema.sql, checks
 *      schema_migrations, applies db/schema.sql only when needed, and loads
 *      db/seed.sql only when the personas table is empty.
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

async function isSchemaVersionApplied(pool, version) {
  try {
    const { rows } = await pool.query(
      "SELECT 1 FROM schema_migrations WHERE version = $1 LIMIT 1",
      [version],
    );
    return rows.length > 0;
  } catch {
    // Table does not exist yet on fresh or older databases.
    return false;
  }
}

async function main() {
  const pool = createPool();

  try {
    const schemaSql = readFileSync(join(root, "db/schema.sql"), "utf8");
    const schemaHash = createHash("sha256").update(schemaSql).digest("hex").slice(0, 16);
    const version = `schema-${schemaHash}`;

    if (await isSchemaVersionApplied(pool, version)) {
      console.log(`[db:init] Schema version ${version} already applied — skipping DDL`);
      return;
    }

    console.log(`[db:init] Applying schema (${version}) from db/schema.sql`);
    await pool.query(schemaSql);

    await pool.query(
      `INSERT INTO schema_migrations (version)
       VALUES ($1)
       ON CONFLICT (version) DO NOTHING`,
      [version],
    );

    const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM personas");
    const personaCount = rows[0]?.count ?? 0;

    if (personaCount === 0) {
      console.log("[db:init] Personas table empty — loading db/seed.sql");
      const seedSql = readFileSync(join(root, "db/seed.sql"), "utf8");
      await pool.query(seedSql);
      console.log("[db:init] Seed data loaded");
    } else {
      console.log(`[db:init] Found ${personaCount} personas — skipping seed`);
    }

    console.log("[db:init] Database ready");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("[db:init] Failed:", error);
  process.exit(1);
});
