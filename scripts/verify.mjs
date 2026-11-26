import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const root = fileURLToPath(new URL("../", import.meta.url));
const checks = [
  { name: "Release version consistency", args: ["scripts/check-release-version.mjs"] },
  { name: "Lint", args: ["node_modules/eslint/bin/eslint.js", "."] },
  { name: "Core correctness", args: ["scripts/run-all-tests.mjs"] },
  { name: "Desktop compilation", args: ["node_modules/typescript/bin/tsc", "-p", "tsconfig.electron.json"] },
  // Next generates route types before the explicit type check, including on a fresh clone.
  { name: "Production build", args: ["node_modules/next/dist/bin/next", "build"] },
  { name: "Type check", args: ["node_modules/typescript/bin/tsc", "--noEmit"] },
  { name: "Shop workflows", args: ["scripts/run-workflow-tests.mjs"] },
];
for (const check of checks) {
  console.log(`\nVerifying: ${check.name}\n`);
  // A fresh CI checkout has no shop schema. Test that condition explicitly,
  // instead of letting an existing developer database hide prerender queries.
  const buildData = check.name === "Production build" ? mkdtempSync(path.join(tmpdir(), "kirana-build-")) : null;
  const env = buildData
    ? { ...process.env, DATABASE_URL: `file:${path.join(buildData, "shop.db")}`, KIRANA_DATA_DIR: buildData }
    : check.name === "Shop workflows" ? { ...process.env, KIRANA_E2E_BUILD_READY: "1" } : process.env;
  let result;
  try {
    result = spawnSync(process.execPath, check.args.map((arg, index) => index === 0 ? path.join(root, arg) : arg), { cwd: root, env, stdio: "inherit" });
  } finally {
    if (buildData) rmSync(buildData, { recursive: true, force: true });
  }
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log("\nKirana verification passed.\n");
