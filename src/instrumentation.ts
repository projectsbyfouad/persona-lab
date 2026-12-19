/**
 * Server bootstrap hooks for Next.js.
 *
 * Why: Provider SDKs use native fetch; OPENSSL_CONF must be set before first TLS use.
 * How: Resolves lib/bootstrap-openssl.mjs from process.cwd() as a file URL at runtime
 *      instead of a relative path, because Next.js emits this file into
 *      `.next/server/instrumentation.js` where `../lib/...` would point inside `.next/`.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { join } = await import(/* webpackIgnore: true */ "node:path");
  const { pathToFileURL } = await import(/* webpackIgnore: true */ "node:url");
  const bootstrapUrl = pathToFileURL(
    join(process.cwd(), "lib", "bootstrap-openssl.mjs"),
  ).href;

  await import(/* webpackIgnore: true */ bootstrapUrl);
}