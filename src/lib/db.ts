import { Pool, type PoolConfig } from "pg";

/**
 * Shared PostgreSQL connection pool for Railway-managed Postgres.
 *
 * Why: Reuse connections across API routes instead of opening one per request.
 * How: Lazy pool creation on first query; cached on globalThis in dev to survive
 *      Next.js hot reloads. SSL is enabled only when the connection string requires it.
 */
declare global {
  var __personaLabPool: Pool | undefined;
}

/**
 * Decide whether the pg driver should negotiate TLS for this connection string.
 *
 * Why: Railway public URLs need SSL, but private *.railway.internal URLs and local
 *      dev hosts do not. Forcing SSL on internal hosts causes connection failures
 *      even when the database is healthy and seeded.
 */
export function resolvePgSsl(
  connectionString: string,
): PoolConfig["ssl"] | undefined {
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

  // Default for hosted Postgres outside local/internal networks.
  return { rejectUnauthorized: false };
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  return new Pool({
    connectionString,
    ssl: resolvePgSsl(connectionString),
  });
}

let cachedPool: Pool | null = null;

/**
 * Return the shared pool, creating it on first use.
 *
 * Why: Eager pool creation at module import can fail during `next build` when
 *      DATABASE_URL is unavailable or the database network is not reachable yet.
 */
export function getPool(): Pool {
  if (cachedPool) {
    return cachedPool;
  }

  if (process.env.NODE_ENV !== "production" && globalThis.__personaLabPool) {
    cachedPool = globalThis.__personaLabPool;
    return cachedPool;
  }

  const pool = createPool();
  cachedPool = pool;

  if (process.env.NODE_ENV !== "production") {
    globalThis.__personaLabPool = pool;
  }

  return pool;
}
