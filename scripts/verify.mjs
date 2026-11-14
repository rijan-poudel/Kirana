import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const checks = [
  { name: "Core correctness", args: ["scripts/run-all-tests.mjs"] },
  { name: "Desktop compilation", args: ["node_modules/typescript/bin/tsc", "-p", "tsconfig.electron.json"] },
  // Next generates route types before the explicit type check, including on a fresh clone.
  { name: "Production build", args: ["node_modules/next/dist/bin/next", "build"] },
  { name: "Type check", args: ["node_modules/typescript/bin/tsc", "--noEmit"] },
  { name: "Shop workflows", args: ["scripts/run-workflow-tests.mjs"] },
];
for (const check of checks) {
  console.log(`\nVerifying: ${check.name}\n`);
  const env = check.name === "Shop workflows" ? { ...process.env, KIRANA_E2E_BUILD_READY: "1" } : process.env;
  const result = spawnSync(process.execPath, check.args.map((arg, index) => index === 0 ? path.join(root, arg) : arg), { cwd: root, env, stdio: "inherit" });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log("\nKirana verification passed.\n");
