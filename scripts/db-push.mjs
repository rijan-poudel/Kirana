import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
if (fs.existsSync(path.join(root, ".env"))) process.loadEnvFile(path.join(root, ".env"));
const url = process.env.DATABASE_URL || "file:./shop.db";
if (!url.startsWith("file:")) throw new Error("DATABASE_URL must point to a local SQLite file.");
const filename = url.slice(5).split("?")[0];
const databasePath = path.resolve(root, "prisma", filename);
// Some Prisma engine builds fail to initialize a missing SQLite file. Opening
// in append mode creates it safely and never truncates an existing database.
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
fs.closeSync(fs.openSync(databasePath, "a"));
const result = spawnSync(process.execPath, [path.join(root, "node_modules/prisma/build/index.js"), "db", "push", ...process.argv.slice(2)], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: url },
  stdio: "inherit",
});
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
