/**
 * Server bootstrap hooks for Next.js.
 *
 * Why: Provider SDKs use native fetch; OPENSSL_CONF must be set before first TLS use.
 */
import "../lib/bootstrap-openssl.mjs";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
}