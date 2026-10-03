/**
 * Test-only stand-in for `@prisma/client`. The generated client is CommonJS,
 * and plain-Node ESM imports of it fail named-export detection — so this shim
 * pulls it through createRequire (which never has that problem) and re-exports
 * the names the app code uses. Only wired up when KIRANA_TEST_STUBS=1.
 *
 * The real package is loaded by relative path, not the bare specifier: the
 * alias hook redirects that specifier here, so using it again would recurse.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const client = require("../../node_modules/@prisma/client");

export const PrismaClient = client.PrismaClient;
export const Prisma = client.Prisma;
export default client;
