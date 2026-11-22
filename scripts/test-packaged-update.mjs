import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { _electron as electron } from "playwright";
import { prepareUpgradeShop } from "./packaged-update-setup.mjs";

// Use a disposable release runner because this test exercises the actual installed app.
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.ok(process.platform === "win32" || process.platform === "darwin");
const [baseline, candidate, previousVersion, version] = process.argv.slice(2);
assert.ok(baseline && candidate && previousVersion && version);
const mac = process.platform === "darwin";
const root = process.env.RUNNER_TEMP;
assert.ok(root);
const installation = path.join(root, "Kirana upgrade test");
const data = path.join(mac ? path.join(homedir(), "Library", "Application Support") : process.env.APPDATA, "Kirana");
assert.ok(!existsSync(data), "Upgrade smoke requires a fresh runner profile.");
await mkdir(installation);

let executable;
if (mac) {
  const mount = path.join(root, "kirana-baseline-mount");
  await mkdir(mount);
  execFileSync("/usr/bin/hdiutil", ["attach", baseline, "-readonly", "-nobrowse", "-mountpoint", mount], { timeout: 120_000 });
  try {
    execFileSync("/usr/bin/ditto", [path.join(mount, "Kirana POS.app"), path.join(installation, "Kirana POS.app")], { timeout: 120_000 });
  } finally {
    execFileSync("/usr/bin/hdiutil", ["detach", mount], { timeout: 30_000 });
  }
  executable = path.join(installation, "Kirana POS.app", "Contents", "MacOS", "Kirana POS");
} else {
  execFileSync(baseline, ["/S", `/D=${installation}`], { timeout: 120_000, windowsVerbatimArguments: true });
  executable = path.join(installation, "Kirana POS.exe");
}
assert.ok(existsSync(executable), "Previous release did not install.");

const updateDirectory = path.join(data, "updates");
await mkdir(updateDirectory, { recursive: true });
const name = `Kirana-POS-v${version}-${mac ? "macOS-AppleSilicon.dmg" : "Windows-Setup.exe"}`;
const installer = path.join(updateDirectory, name);
await cp(candidate, installer);
const hash = createHash("sha256");
for await (const chunk of createReadStream(installer)) hash.update(chunk);
const readyFile = path.join(updateDirectory, "ready.json");
await writeFile(readyFile, JSON.stringify({ name, version, digest: hash.digest("hex") }));

const log = path.join(root, "kirana-upgrade.log");
const app = await electron.launch({
  executablePath: executable,
  timeout: 90_000,
  env: { ...process.env, KIRANA_DESKTOP_LOG: log },
});
try {
  const window = await app.firstWindow({ timeout: 60_000 });
  await window.waitForFunction(() => location.origin.startsWith("http://127.0.0.1:"));
  assert.equal(await window.evaluate(() => globalThis.kiranaDesktop.getAppVersion()), previousVersion);
  const origin = new URL(window.url()).origin;
  const database = path.join(data, "shop.db");
  const db = new DatabaseSync(database);
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec("CREATE TABLE release_smoke (value TEXT NOT NULL); INSERT INTO release_smoke VALUES ('stock survives');");
  } finally {
    db.close();
  }

  await window.goto(`${origin}/settings?section=updates`);
  if (await prepareUpgradeShop(window)) {
    console.log("Completed first-run setup in the disposable previous-release installation.");
    await window.goto(`${origin}/settings?section=updates`);
  }
  const restart = window.getByRole("button", { name: "Restart to update", exact: true });
  // The baseline makes an anonymous startup check of the private feed.
  // Wait for it to finish so the initial background check releases its lock.
  await window.waitForFunction(async () => {
    const status = await globalThis.kiranaDesktop.getUpdateStatus();
    return status.phase === "ready" && Boolean(status.message);
  }, undefined, { timeout: 60_000 });
  await restart.waitFor({ timeout: 60_000 });
  console.log(`Installed Kirana ${previousVersion} is ready to restart from ${origin}.`);
  const closed = app.waitForEvent("close", { timeout: 120_000 });
  await restart.click();
  await closed;
  console.log("Previous app closed. Waiting for the installed update.");

  // The original process closed. The replacement must serve the shop and consume
  // the staged installer, which the older process leaves in place.
  const deadline = Date.now() + 180_000;
  let restarted = false;
  while (Date.now() < deadline) {
    if (!existsSync(readyFile) && !existsSync(installer)) {
      restarted = await fetch(`${origin}/api/alerts`, { signal: AbortSignal.timeout(2_000) })
        .then(async (response) => response.ok && (await response.json()).ok === true, () => false);
      if (restarted) break;
    }
    await delay(1_000);
  }
  if (!restarted && !mac) {
    const versionInfo = execFileSync("powershell.exe", ["-NoProfile", "-Command",
      "(Get-Item -LiteralPath $env:KIRANA_SMOKE_EXECUTABLE).VersionInfo.ProductVersion; Get-Process -Name 'Kirana POS' -ErrorAction SilentlyContinue | Select-Object Id, Path"],
    { encoding: "utf8", env: { ...process.env, KIRANA_SMOKE_EXECUTABLE: executable }, timeout: 20_000 });
    console.error(`Windows installation diagnostics:
${versionInfo}`);
  }
  assert.ok(restarted, `Updated app did not reopen and clear its cache (ready file: ${existsSync(readyFile)}, installer: ${existsSync(installer)}).`);

  const backups = await readdir(path.join(data, "backups"));
  const backup = backups.find((file) => file.startsWith("pre-update-") && file.endsWith(".db"));
  assert.ok(backup, "The update did not make a backup.");
  for (const file of [database, path.join(data, "backups", backup)]) {
    const check = new DatabaseSync(file, { readOnly: true });
    try {
      assert.equal(check.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
      assert.equal(check.prepare("SELECT value FROM release_smoke").get().value, "stock survives");
    } finally {
      check.close();
    }
  }
  console.log(`Kirana ${previousVersion} → ${version} restarted with the database and backup intact.`);
} finally {
  const diagnostics = await readFile(log, "utf8").catch(() => "");
  if (diagnostics) console.log(diagnostics);
  await app.close().catch(() => {});
}
