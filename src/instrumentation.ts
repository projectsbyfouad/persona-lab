/**
 * Server bootstrap hooks for Next.js.
 *
 * Why: Provider SDKs use native fetch; OPENSSL_CONF must be set before first TLS use.
 * How: Dynamic import avoids bundling Node-only bootstrap code into the webpack graph.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  await import(
    /* webpackIgnore: true */ "../lib/bootstrap-openssl.mjs"
  );
}