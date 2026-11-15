import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const envFile = path.join(root, ".env");
if (!fs.existsSync(envFile)) {
  fs.copyFileSync(path.join(root, ".env.example"), envFile, fs.constants.COPYFILE_EXCL);
  console.log("Created local settings (.env).");
}
process.loadEnvFile(envFile);
function run(script, args = []) {
  const result = spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, env: process.env, stdio: "inherit" });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const databasePath = path.resolve(root, "prisma", (process.env.DATABASE_URL || "file:./shop.db").slice(5).split("?")[0]);
const fresh = !fs.existsSync(databasePath) || fs.statSync(databasePath).size === 0;
run("scripts/db-push.mjs");
if (fresh) {
  const database = new DatabaseSync(databasePath);
  try {
    database.prepare(`INSERT INTO "AppSetting" ("key", "value", "updatedAt")
      VALUES ('setupRequired', 'true', datetime('now'))
      ON CONFLICT("key") DO NOTHING;`).run();
  } finally { database.close(); }
}
if (process.argv.includes("--demo")) run("prisma/seed.js");
console.log("\nReady. Run npm run dev, then open http://localhost:3000.\nFor faster daily use: npm run build, then npm start.");
