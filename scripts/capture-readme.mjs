import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { PrismaClient } from "@prisma/client";
import { once } from "node:events";

const directory = await mkdtemp(path.join(tmpdir(), "kirana-readme-"));
const databaseUrl = `file:${path.join(directory, "shop.db")}`;
const env = { ...process.env, DATABASE_URL: databaseUrl, KIRANA_DATA_DIR: directory,
  TURSO_DATABASE_URL: "", TURSO_AUTH_TOKEN: "", VERCEL: "", KIRANA_NEXT_DIST_DIR: ".next-prod" };
const origin = "http://127.0.0.1:3018";
const out = path.resolve("docs/screenshots");
let server;
let browser;
try {
  await mkdir(out, { recursive: true });
  execFileSync(process.execPath, ["scripts/db-push.mjs", "--skip-generate"], { env, stdio: "inherit" });
  execFileSync(process.execPath, ["prisma/seed.js"], { env, stdio: "inherit" });
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await prisma.appSetting.upsert({ where: { key: "shopName" }, update: { value: "Kirana Demo" }, create: { key: "shopName", value: "Kirana Demo" } });
    await prisma.appSetting.upsert({ where: { key: "shopAddress" }, update: { value: "Demonstration shop" }, create: { key: "shopAddress", value: "Demonstration shop" } });
    const products = await prisma.product.findMany({ orderBy: { name: "asc" } });
    for (const [index, product] of products.entries()) {
      const quantity = index === 0 ? 0 : index < 4 ? index * 2 : product.stockQuantity;
      await prisma.product.update({ where: { id: product.id }, data: { stockQuantity: quantity } });
      if (quantity > 0) await prisma.stockMove.create({ data: {
        productId: product.id, delta: quantity, reason: "OPENING", note: "Demo opening stock",
      } });
    }
  } finally { await prisma.$disconnect(); }
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3018"], { env, stdio: "inherit" });
  for (let attempt = 0; ; attempt++) {
    if (server.exitCode !== null || attempt === 60) throw new Error("Demo server did not start.");
    try { if ((await fetch(origin + "/api/health")).ok) break; } catch { /* wait for startup */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1, colorScheme: "light" });
  for (const [name, route] of [
    ["stock-overview", "/inventory/overview"], ["inventory", "/inventory"], ["receive-stock", "/inventory/move"],
    ["stock-count", "/count"], ["reorder", "/reorder"], ["counter", "/billing"],
  ]) {
    const response = await page.goto(origin + route, { waitUntil: "networkidle" });
    if (!response?.ok()) throw new Error(`Failed to render ${route}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(out, name + ".png"), animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/inventory", { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(out, "inventory-mobile.png"), animations: "disabled" });
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
  await rm(directory, { recursive: true, force: true });
}
