import fs from "node:fs";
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
run("scripts/db-push.mjs");
if (process.argv.includes("--demo")) run("prisma/seed.js");
console.log("\nReady. Run npm run dev, then open http://localhost:3000.\nFor faster daily use: npm run build, then npm start.");
