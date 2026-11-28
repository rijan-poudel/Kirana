// Push the Prisma schema to a hosted libSQL/Turso database.
//
// The local flow uses `npm run db:push` (Prisma CLI + a local file). Prisma's
// CLI cannot open a libsql:// URL for a sqlite-provider schema, so hosted
// databases are seeded by diffing the schema to SQL and executing it over the
// libSQL client directly.
//
// Usage:
//   node scripts/db-push-turso.mjs            # apply the schema
//   node scripts/db-push-turso.mjs --dry-run  # print the SQL, change nothing
//
// Env:
//   TURSO_DATABASE_URL   libsql://… (a file: URL also works for local testing)
//   TURSO_AUTH_TOKEN     required for libsql://, ignored for file:

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dryRun = process.argv.includes("--dry-run");
const url = process.env.TURSO_DATABASE_URL?.trim();
if (!url) {
  console.error("Set TURSO_DATABASE_URL first (e.g. libsql://kirana-<org>.turso.io).");
  process.exit(1);
}

// 1. Render the sqlite-dialect CREATE TABLE statements from the Prisma schema.
const diff = spawnSync(
  process.execPath,
  [
    path.join(root, "node_modules/prisma/build/index.js"),
    "migrate",
    "diff",
    "--from-empty",
    "--to-schema-datamodel",
    path.join(root, "prisma/schema.prisma"),
    "--script",
  ],
  { cwd: root, encoding: "utf8" },
);
if (diff.status !== 0) {
  console.error(diff.stderr || "prisma migrate diff failed.");
  process.exit(1);
}
const sql = diff.stdout;
if (dryRun) {
  console.log(sql);
  process.exit(0);
}

const { createClient } = await import("@libsql/client");
const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

// 2. Refuse to touch a database that already holds tables — this script only
// stands up a fresh hosted database. Existing shops must restore a backup.
const existing = await client.execute(
  "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_prisma\\_migrations' ESCAPE '\\'",
);
if (existing.rows.length > 0) {
  console.error(
    `Refusing: the database already has ${existing.rows.length} table(s) (${existing.rows
      .map((r) => r.name)
      .join(", ")}). Restore a backup instead of re-pushing the schema.`,
  );
  process.exit(1);
}

// 3. Apply every statement in one shot.
await client.batch(sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean), "write");
console.log(`✓ Schema applied to ${url}`);
