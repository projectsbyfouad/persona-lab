import { Pool } from "pg";

import { resolvePgSsl } from "../../lib/tls-policy.mjs";

export { resolvePgSsl } from "../../lib/tls-policy.mjs";

/**
 * Shared PostgreSQL connection pool for Railway-managed Postgres.
 *
 * Why: Reuse connections across API routes instead of opening one per request.
 * How: Lazy pool creation on first query so `next build` succeeds before DATABASE_URL
 *      is reachable. SSL is skipped on Railway's private network (`*.railway.internal`)
 *      and enforced with TLS 1.3 elsewhere.
 */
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

  cachedPool = createPool();
  return cachedPool;
}
