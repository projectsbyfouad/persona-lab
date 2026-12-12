/**
 * Load before any TLS handshakes so OpenSSL prefers hybrid ML-KEM key exchange.
 *
 * Why: @google/genai uses native fetch without a custom agent; OPENSSL_CONF sets defaults.
 * How: Referenced from package.json via `node --import` and from instrumentation.ts.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const libDir = dirname(fileURLToPath(import.meta.url));

if (!process.env.OPENSSL_CONF?.trim()) {
  const useFallback = process.env.TLS_ALLOW_CLASSICAL_KEX === "1";
  const fileName = useFallback
    ? "openssl-pq-groups-fallback.cnf"
    : "openssl-pq-groups.cnf";
  process.env.OPENSSL_CONF = join(libDir, fileName);
}