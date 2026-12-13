/**
 * Shared TLS policy for Postgres (pg) and outbound HTTPS (undici/fetch).
 *
 * Why: Post-quantum readiness depends on preferring hybrid TLS 1.3 key exchange
 *      (X25519MLKEM768) before classical ECDHE fallbacks allowed by policy.
 * How: Centralizes OpenSSL group ordering, TLS 1.3-only bounds, and CA verification
 *      so deploy scripts and the Next.js server behave the same.
 */
import { readFileSync } from "node:fs";

/**
 * @typedef {import('node:tls').ConnectionOptions & { groups: string }} OutboundTlsConnectOptions
 */

/** Hybrid first, then NIST P-384 ECDHE — no classical-only X25519 unless opted in. */
export const DEFAULT_TLS_GROUPS_HYBRID_FIRST = "X25519MLKEM768:P-384";

/** Escape hatch when a peer does not yet negotiate ML-KEM hybrids. */
export const DEFAULT_TLS_GROUPS_WITH_CLASSICAL_FALLBACK =
  "X25519MLKEM768:P-384:X25519";

/**
 * Ordered TLS 1.3 groups for key exchange. Override with TLS_GROUPS.
 * Set TLS_ALLOW_CLASSICAL_KEX=1 to append X25519 after P-384.
 */
export function getTlsGroups() {
  const explicit = process.env.TLS_GROUPS?.trim();
  if (explicit) return explicit;

  if (process.env.TLS_ALLOW_CLASSICAL_KEX === "1") {
    return DEFAULT_TLS_GROUPS_WITH_CLASSICAL_FALLBACK;
  }

  return DEFAULT_TLS_GROUPS_HYBRID_FIRST;
}

function readOptionalCaBundle() {
  const inline =
    process.env.DATABASE_SSL_CA?.trim() || process.env.TLS_EXTRA_CA?.trim();
  if (inline) return inline;

  const caFile =
    process.env.DATABASE_SSL_CA_FILE?.trim() ||
    process.env.TLS_EXTRA_CA_FILE?.trim();
  if (caFile) {
    return readFileSync(caFile, "utf8");
  }

  return undefined;
}

/** When false, TLS verification is disabled (local debugging only). */
export function shouldVerifyTlsPeers() {
  return process.env.TLS_INSECURE_SKIP_VERIFY !== "1";
}

/**
 * Node tls.connect / undici Agent.connect options for outbound and Postgres TLS.
 *
 * @returns {OutboundTlsConnectOptions}
 */
export function getOutboundTlsConnectOptions() {
  const ca = readOptionalCaBundle();

  return {
    minVersion: "TLSv1.3",
    maxVersion: "TLSv1.3",
    groups: getTlsGroups(),
    rejectUnauthorized: shouldVerifyTlsPeers(),
    ...(ca ? { ca } : {}),
  };
}

function shouldDisablePgSsl(connectionString) {
  return (
    /(?:^|[?&])sslmode=disable(?:&|$)/i.test(connectionString) ||
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1") ||
    connectionString.includes(".railway.internal")
  );
}

/**
 * pg Pool ssl option: undefined on private/local hosts, otherwise PQ-preferring TLS 1.3.
 *
 * @param {string} connectionString
 * @returns {OutboundTlsConnectOptions | undefined}
 */
export function resolvePgSsl(connectionString) {
  if (shouldDisablePgSsl(connectionString)) {
    return undefined;
  }

  return getOutboundTlsConnectOptions();
}
