import { Pool } from "pg";

/**
 * Shared PostgreSQL connection pool for Railway-managed Postgres.
 *
 * Why: Reuse connections across API routes instead of opening one per request.
 * How: Reads DATABASE_URL from the environment; pool is cached on globalThis in dev
 *      to survive Next.js hot reloads.
 */
declare global {
  // eslint-disable-next-line no-var
  var __personaLabPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  return new Pool({
    connectionString,
    // Railway Postgres requires SSL outside local Docker setups.
    ssl: connectionString.includes("localhost")
      ? undefined
      : { rejectUnauthorized: false },
  });
}

export const pool = globalThis.__personaLabPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalThis.__personaLabPool = pool;
}
