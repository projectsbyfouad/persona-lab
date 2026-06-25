/**
 * Apply PostgreSQL schema and seed data before the app starts on Railway.
 *
 * Why: Cloud deploys should not require manual SQL in the Railway dashboard.
 * How: Runs db/schema.sql on every start (idempotent via IF NOT EXISTS), then
 *      loads db/seed.sql only when the personas table is empty.
 */
import { readFileSync, readdirSync } from "fs";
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

async function runSqlFile(pool, relativePath) {
  const sql = readFileSync(join(root, relativePath), "utf8");
  await pool.query(sql);
}

async function main() {
  const pool = createPool();

  try {
    console.log("[db:init] Applying schema from db/schema.sql");
    await runSqlFile(pool, "db/schema.sql");

    const migrationsDir = join(root, "db/migrations");
    const migrationFiles = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();

    for (const file of migrationFiles) {
      console.log(`[db:init] Applying migration ${file}`);
      await runSqlFile(pool, join("db/migrations", file));
    }

    const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM personas");
    const personaCount = rows[0]?.count ?? 0;

    if (personaCount === 0) {
      console.log("[db:init] Personas table empty — loading db/seed.sql");
      await runSqlFile(pool, "db/seed.sql");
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
