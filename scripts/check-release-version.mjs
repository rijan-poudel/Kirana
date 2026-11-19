import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const pkg = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
const displayedVersion = read("lib/constants.ts").match(/export const APP_VERSION = "([^"]+)";/)?.[1];
assert.match(pkg.version, /^\d+\.\d+\.\d+$/, "Stable releases require a numeric major.minor.patch version.");
assert.equal(displayedVersion, pkg.version, "The displayed app version must match the installer.");
assert.equal(lock.version, pkg.version, "The lockfile version must match the installer.");
assert.equal(lock.packages[""].version, pkg.version, "The root dependency version must match the installer.");
if (process.argv[2]) {
  assert.equal(process.argv[2], `v${pkg.version}`, "The release tag must match the installer version.");
}
console.log(`Release version verified: v${pkg.version}`);
