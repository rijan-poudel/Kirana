/**
 * Lets `node scripts/*.ts` import app modules without a bundler in the way.
 *
 * Three gaps to bridge:
 *  - the Next.js `@/` path alias, which plain Node knows nothing about;
 *  - extensionless relative imports, which Node's native TS stripping rejects
 *    because it needs the real `.ts` file;
 *  - the Next.js request modules (`next/cache`, `next/headers`) that server
 *    actions import — DB-backed tests (KIRANA_TEST_STUBS=1, set by the npm
 *    test chain) resolve those to no-op stand-ins instead.
 */
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = pathToFileURL(path.resolve(import.meta.dirname, "..") + path.sep).href;

const TEST_STUBS =
  process.env.KIRANA_TEST_STUBS === "1"
    ? {
        "next/cache":
          "export function revalidatePath() {}\nexport function revalidateTag() {}\nexport function unstable_noStore() { return undefined; }\n",
        "next/headers":
          "export async function cookies() { return { get: () => undefined, set() {}, delete() {} }; }\n" +
          "export async function headers() { return new Map(); }\n" +
          "export function draftMode() { return { isEnabled: false }; }\n",
      }
    : null;

function withExtension(url) {
  if (/\.[cm]?[jt]sx?$/.test(url) || url.endsWith("/")) return url;
  for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
    if (existsSync(new URL(url + ext))) return url + ext;
  }
  return url;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (TEST_STUBS) {
      if (specifier === "next/headers" && process.env.KIRANA_TEST_COOKIE_JAR === "1") {
        const source = "const values = new Map(); export async function cookies() { return { get: k => values.has(k) ? {value:values.get(k)} : undefined, set:(k,v)=>values.set(k,v), delete:k=>values.delete(k) }; } export async function headers(){return new Map();}";
        return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
      }
      if (TEST_STUBS[specifier]) {
        return { url: "data:text/javascript," + encodeURIComponent(TEST_STUBS[specifier]), shortCircuit: true };
      }
      // The generated client is CommonJS; route ESM imports of it through the
      // createRequire shim so named exports survive outside Next.
      if (specifier === "@prisma/client") {
        return nextResolve(pathToFileURL(path.resolve(import.meta.dirname, "stubs/prisma-client.mjs")).href, context);
      }
    }
    if (specifier.startsWith("@/")) {
      return nextResolve(withExtension(ROOT + specifier.slice(2)), context);
    }
    if (
      specifier.startsWith(".") &&
      context.parentURL?.startsWith(ROOT) &&
      !context.parentURL.includes("/node_modules/")
    ) {
      // Only rewrite extensionless imports of *repo source* (the Node TS
      // loader needs the real file). node_modules must never be rewritten:
      // delegating a constructed file:// URL there breaks CJS require() — the
      // default CJS resolver wants a path, not a URL, so e.g. libsql's
      // extensionless `require('./process')` died with MODULE_NOT_FOUND. This
      // surfaced when lib/prisma.ts started importing @prisma/adapter-libsql.
      const candidate = withExtension(new URL(specifier, context.parentURL).href);
      if (candidate !== new URL(specifier, context.parentURL).href) {
        return nextResolve(candidate, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
