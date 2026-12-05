import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(rootDir, "src");

function resolveCandidate(basePath) {
  for (const candidate of [basePath, `${basePath}.ts`, `${basePath}.tsx`, join(basePath, "index.ts")]) {
    if (existsSync(candidate)) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

const serverOnlyStub = join(rootDir, "scripts", "test-stubs", "server-only.mjs");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: pathToFileURL(serverOnlyStub).href, shortCircuit: true };
    }

    if (specifier.startsWith("@/")) {
      const target = resolveCandidate(join(srcDir, specifier.slice(2)));
      if (target) {
        return { url: target, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const target = resolveCandidate(resolve(parentDir, specifier));
      if (target) {
        return { url: target, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },
});
