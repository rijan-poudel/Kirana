import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Keep demonstration IDs stable across UI rebuilds. Never use the live shop DB.
const root = fileURLToPath(new URL("../", import.meta.url));
const directory = path.join(root, "data", "ui-preview");
fs.mkdirSync(directory, { recursive: true });
const database = path.join(directory, "shop.db");
const fresh = !fs.existsSync(database);
const env = { ...process.env, DATABASE_URL: `file:${database}`, KIRANA_DATA_DIR: directory };
for (const [script, args] of [["scripts/db-push.mjs", ["--skip-generate"]], ...(fresh ? [["prisma/seed.js", []]] : [])]) {
  const result = spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, env, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", process.env.PORT ?? "3010", "-H", "0.0.0.0"], { cwd: root, env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
server.on("exit", code => process.exit(code ?? 0));
