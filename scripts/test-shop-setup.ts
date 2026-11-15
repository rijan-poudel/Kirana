import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-setup-test-"));
process.env.DATABASE_URL = `file:${path.join(directory, "shop.db")}`;
process.env.KIRANA_DATA_DIR = directory;
const prepared = spawnSync(process.execPath, ["scripts/db-push.mjs", "--skip-generate"], { env: process.env, stdio: "pipe" });
assert.equal(prepared.status, 0, prepared.stderr?.toString());
const prisma = (await import("@/lib/prisma")).default;
const { getShopSetup } = await import("@/lib/shop-profile-server");
const { saveShopProfile } = await import("@/actions/shop-profile-actions");
const { EMPTY_SHOP_PROFILE, validateShopProfile } = await import("@/lib/shop-profile");
const { storePin, deletePin } = await import("@/lib/pin");
try {
  // Exercise the real desktop bootstrap, including the automatic starter catalog.
  const { runPreFlightMigrations } = await import("@/lib/migrate");
  const { PrismaClient } = await import("@prisma/client");
  const desktopPath = path.join(directory, "desktop.db");
  const migration = runPreFlightMigrations(desktopPath);
  assert.equal(migration.ok, true, migration.error);
  const desktop = new PrismaClient({ datasources: { db: { url: `file:${desktopPath}` } } });
  try {
    assert.equal((await desktop.appSetting.findUniqueOrThrow({ where: { key: "setupRequired" } })).value, "true");
    assert.ok(await desktop.product.count(), "Real desktop bootstrap seeds products");
    await desktop.appSetting.update({ where: { key: "setupRequired" }, data: { value: "false" } });
    assert.equal(runPreFlightMigrations(desktopPath).ok, true);
    assert.equal((await desktop.appSetting.findUniqueOrThrow({ where: { key: "setupRequired" } })).value, "false", "Restart must not repeat onboarding");
  } finally { await desktop.$disconnect(); }
  assert.equal((await getShopSetup()).required, true, "Empty web install needs setup");
  const invalid = await saveShopProfile({ ...EMPTY_SHOP_PROFILE, name: "   " });
  assert.equal(invalid.ok, false);
  assert.equal(await prisma.appSetting.count(), 0, "Validation failure must not complete setup");
  const product = await prisma.product.create({ data: { name: "Existing rice", category: "Staples", baseUnit: "kg", retailPrice: 100, wholesalePrice: 90, costPrice: 80, stockQuantity: 5 } });
  assert.equal((await getShopSetup()).required, false, "Existing shops must keep working without onboarding");
  await prisma.appSetting.create({ data: { key: "setupRequired", value: "true" } });
  assert.equal((await getShopSetup()).required, true, "Desktop starter products must not bypass setup");
  const profile = { ...EMPTY_SHOP_PROFILE, name: "  Himalayan Mart  ", address: "Gaindakot", phone: "9800000000", pan: "123456789", receiptWidth: 80 };
  for (const logo of ["https://example.com/logo.png", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/png;base64," + "a".repeat(600_001)]) {
    assert.ok(validateShopProfile({ ...profile, logo }), "Invalid or oversized logo rejected server-side");
  }
  assert.ok(validateShopProfile({ ...profile, receiptWidth: 90 }));
  await storePin("1234");
  const blocked = await saveShopProfile(profile);
  assert.equal(blocked.ok, false, "Owner lock must protect identity changes");
  assert.equal((await getShopSetup()).required, true);
  await deletePin();
  assert.equal((await saveShopProfile(profile)).ok, true);
  const saved = await getShopSetup();
  assert.equal(saved.required, false);
  assert.equal(saved.profile.name, "Himalayan Mart");
  assert.equal(saved.profile.pan, "123456789");
  assert.equal(saved.profile.receiptWidth, 80);
  assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stockQuantity, 5, "Setup must preserve existing stock");
  await saveShopProfile({ ...saved.profile, name: "New company", logo: "data:image/png;base64,YQ==" });
  assert.equal((await getShopSetup()).profile.name, "New company");
  await saveShopProfile({ ...saved.profile, logo: "" });
  assert.equal((await getShopSetup()).profile.logo, "");
  console.log("Shop setup: fresh installs, legacy data, starter catalog, validation, PIN guard and persistence passed.");
} finally {
  await prisma.$disconnect();
  fs.rmSync(directory, { recursive: true, force: true });
}
