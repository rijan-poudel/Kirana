import path from "node:path";
import fs from "node:fs";
import os from "node:os";

/**
 * Centralized, update-proof path management for Kirana.
 *
 * Core Principle: Application code and dependencies are ephemeral/updatable;
 * shop data (SQLite ledger, receipt photos, product images, backups) is persistent.
 *
 * Canonical OS Data Locations:
 * - macOS:   ~/Library/Application Support/Kirana
 * - Windows: %APPDATA%\Kirana (e.g. C:\Users\<user>\AppData\Roaming\Kirana)
 * - Linux:   ~/.local/share/Kirana
 */

const APP_NAME = "Kirana";

/**
 * Resolves the root persistent data directory.
 * If KIRANA_DATA_DIR is explicitly passed (e.g. by Electron host), it takes precedence.
 * In development, falls back to the workspace root for developer ergonomics.
 */
export function getDataDir(): string {
  if (process.env.KIRANA_DATA_DIR && process.env.KIRANA_DATA_DIR.trim().length > 0) {
    return path.resolve(process.env.KIRANA_DATA_DIR.trim());
  }

  // In development and test runs, default to workspace root
  if (process.env.NODE_ENV !== "production") {
    return process.cwd();
  }

  // Production standalone defaults by OS
  const platform = process.platform;
  if (platform === "darwin") {
    const home = process.env.HOME || os.homedir();
    return path.join(home, "Library", "Application Support", APP_NAME);
  } else if (platform === "win32") {
    const appData = process.env.APPDATA || (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, "AppData", "Roaming") : os.homedir());
    return path.join(appData, APP_NAME);
  } else {
    // Linux / BSD
    const dataHome = process.env.XDG_DATA_HOME || path.join(process.env.HOME || os.homedir(), ".local", "share");
    return path.join(dataHome, APP_NAME);
  }
}

/** Directory for WAL checkpoints and compressed 3-2-1 backup archives */
export function getBackupsDir(): string {
  return path.join(getDataDir(), "backups");
}

/** Directory for vendor bill photos & QR evidence */
export function getBillPhotosDir(): string {
  return path.join(getDataDir(), "data", "bill-photos");
}

/** Directory for user-uploaded product shelf images */
export function getProductUploadsDir(): string {
  return path.join(getDataDir(), "uploads", "products");
}

/** Writable cache directory for Next.js image optimization and fetch cache */
export function getNextCacheDir(): string {
  return path.join(getDataDir(), "cache");
}

/** Resolved filesystem path to the primary SQLite database */
export function getDatabasePath(): string {
  // Prisma resolves a relative local URL against the schema directory. A source
  // install may keep attachments in KIRANA_DATA_DIR and its ledger elsewhere.
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const filename = url.slice("file:".length).split("?")[0];
    if (filename) return path.resolve(process.cwd(), "prisma", filename);
  }

  // Without a datasource override, Electron and isolated test runs use shop.db.
  if (process.env.KIRANA_DATA_DIR && process.env.KIRANA_DATA_DIR.trim().length > 0) {
    return path.join(getDataDir(), "shop.db");
  }

  // In development and test runs without explicit KIRANA_DATA_DIR, if prisma/shop.db exists, use it.
  const legacyPrismaPath = path.join(process.cwd(), "prisma", "shop.db");
  if (process.env.NODE_ENV !== "production" && fs.existsSync(legacyPrismaPath)) {
    return legacyPrismaPath;
  }
  return path.join(getDataDir(), "shop.db");
}

/**
 * Formats a local filesystem path into a valid SQLite file URL for Prisma,
 * correctly handling Windows backslashes, drive letters, and spaces.
 */
export function formatSqliteUrl(dbFilePath: string, connectionLimit = 1): string {
  // Normalize Windows backslashes to forward slashes for URI scheme
  const normalized = dbFilePath.split(path.sep).join("/");
  // Ensure connection limit query param is appended
  return `file:${normalized}?connection_limit=${connectionLimit}`;
}

/**
 * Ensures all required persistent data subdirectories exist.
 */
export function ensureDataDirectories(): void {
  const dirs = [
    getDataDir(),
    getBackupsDir(),
    getBillPhotosDir(),
    getProductUploadsDir(),
    getNextCacheDir(),
  ];

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}
