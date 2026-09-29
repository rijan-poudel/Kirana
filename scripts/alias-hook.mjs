/**
 * Lets `node scripts/*.ts` import app modules without a bundler in the way.
 *
 * Two gaps to bridge:
 *  - the Next.js `@/` path alias, which plain Node knows nothing about;
 *  - extensionless relative imports, which Node's native TS stripping rejects
 *    because it needs the real `.ts` file.
 *
 * Registered via `node --import ./scripts/register-alias.mjs`.
 */
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = pathToFileURL(path.resolve(import.meta.dirname, "..") + path.sep).href;

function withExtension(url) {
  if (/\.[cm]?[jt]sx?$/.test(url) || url.endsWith("/")) return url;
  for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
    if (existsSync(new URL(url + ext))) return url + ext;
  }
  return url;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(withExtension(ROOT + specifier.slice(2)), context);
    }
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      return nextResolve(withExtension(new URL(specifier, context.parentURL).href), context);
    }
    return nextResolve(specifier, context);
  },
});
