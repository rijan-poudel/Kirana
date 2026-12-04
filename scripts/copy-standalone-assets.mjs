import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

/**
 * Copies static assets, public files, and Prisma native engines into
 * the Next.js standalone distribution directory for self-contained desktop execution.
 */

const projectRoot = process.cwd();
const standaloneDir = path.join(projectRoot, ".next-prod", "standalone");

if (!fs.existsSync(standaloneDir)) {
  console.error("Error: Standalone directory not found at:", standaloneDir);
  console.error("Please run 'next build' first with output: 'standalone'.");
  process.exit(1);
}

console.log("[Kirana Packaging] Copying static assets to standalone bundle...");

// 1. Copy public/ -> .next-prod/standalone/public
const publicSrc = path.join(projectRoot, "public");
const publicDest = path.join(standaloneDir, "public");
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDest, { recursive: true });
  console.log("  ✓ Copied public/ assets");
}

// 2. Copy .next-prod/static/ -> .next-prod/standalone/.next-prod/static/
const staticSrc = path.join(projectRoot, ".next-prod", "static");
const staticDest = path.join(standaloneDir, ".next-prod", "static");
if (fs.existsSync(staticSrc)) {
  fs.cpSync(staticSrc, staticDest, { recursive: true });
  console.log("  ✓ Copied .next-prod/static/ chunks");
}

// 3. Ensure Prisma query engines and schema are copied into standalone node_modules
const prismaClientSrc = path.join(projectRoot, "node_modules", ".prisma", "client");
const prismaClientDest = path.join(standaloneDir, "node_modules", ".prisma", "client");

if (fs.existsSync(prismaClientSrc)) {
  fs.mkdirSync(prismaClientDest, { recursive: true });
  for (const file of fs.readdirSync(prismaClientSrc)) {
    if (file.endsWith(".node") || file.endsWith(".prisma") || file.endsWith(".wasm") || file.endsWith(".js") || file.endsWith(".d.ts")) {
      fs.copyFileSync(path.join(prismaClientSrc, file), path.join(prismaClientDest, file));
    }
  }
  console.log("  ✓ Copied multi-target Prisma engines and schema to standalone node_modules");
}

// Load the adapter from the distribution to catch missing native modules before packaging.
const requireStandalone = createRequire(path.join(standaloneDir, "server.js"));
requireStandalone("@prisma/adapter-libsql");
const binding = Object.keys(requireStandalone.cache).find((name) =>
  name.includes(`${path.sep}@libsql${path.sep}`) && name.endsWith(".node"));
if (!binding?.startsWith(standaloneDir + path.sep)) {
  throw new Error("The native libSQL driver must resolve inside the standalone bundle.");
}
console.log("[Kirana Packaging] Standalone bundle is ready for desktop packaging!\n");
