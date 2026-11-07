import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell, type IpcMainInvokeEvent } from "electron";
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import { totalmem } from "node:os";
import { spawn, ChildProcess } from "node:child_process";
import { createUpdateSnapshot, runPreFlightMigrations } from "../lib/migrate";
import { create321BackupArchive } from "../lib/backup-321";
import { checkDesktopUpdate, downloadDesktopUpdate, isNewerVersion, prepareWindowsUpdateFile, updateAssetName, UpdateAccessError, verifyStagedUpdate, type StagedUpdate, type UpdatePlatform } from "./desktop-update";
import { stageMacApplication, launchMacUpdate } from "./mac-update";
import type { LocalUpdateAction, UpdateAction, UpdateStatus } from "./update-types";

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;
let serverPort = 3210;
let preparingUpdate = false;
let installingUpdate = false;
let preparedUpdate: StagedUpdate | null = null;
let updateStatus: UpdateStatus = { installed: app.getVersion(), phase: "unsupported" };
let updateCheck: Promise<void> | null = null;
let updateTimer: ReturnType<typeof setInterval> | undefined;
let updateConnectionBlocked = false;
let lastUpdateCheck = 0;

function updatePlatform(): UpdatePlatform | null {
  if (!app.isPackaged) return null;
  if (process.platform === "win32" && process.arch === "x64") return "win32";
  if (process.platform === "darwin" && process.arch === "arm64") return "darwin";
  return null;
}

function setUpdateStatus(phase: UpdateStatus["phase"], extra: Pick<UpdateStatus, "version" | "message"> = {}) {
  updateStatus = { phase, installed: app.getVersion(), canChooseFile: updatePlatform() === "win32", ...extra };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("desktop-update-status", updateStatus);
}


// 1. Single Instance Lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

app.on("second-instance", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

/**
 * Resolves an available TCP port on loopback.
 */
function findAvailablePort(startPort: number): Promise<number> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(startPort, "127.0.0.1", () => {
      server.once("close", () => resolve(startPort));
      server.close();
    });
    server.on("error", () => {
      resolve(findAvailablePort(startPort + 1));
    });
  });
}

/**
 * Polls the local server until it responds with HTTP 200.
 */
function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        if (res.statusCode === 200 || res.statusCode === 307 || res.statusCode === 308) {
          resolve();
        } else {
          retry();
        }
      });
      req.on("error", () => retry());
      req.end();
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Server readiness timeout after ${timeoutMs}ms at ${url}`));
      } else {
        setTimeout(check, 200);
      }
    };

    check();
  });
}

/**
 * Resolves the canonical update-proof persistent data directory.
 */
function getCanonicalDataDir(): string {
  const dataDir = path.join(app.getPath("appData"), "Kirana");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  // Ensure standard subdirectories exist
  const subdirs = ["backups", "data/bill-photos", "uploads/products", "cache", "quarantine"];
  for (const sub of subdirs) {
    const full = path.join(dataDir, sub);
    if (!fs.existsSync(full)) {
      fs.mkdirSync(full, { recursive: true });
    }
  }

  return dataDir;
}

/**
 * Adopts existing database from workspace if canonical storage is fresh.
 */
function adoptExistingDatabaseIfPresent(dataDir: string): void {
  const targetDb = path.join(dataDir, "shop.db");
  if (fs.existsSync(targetDb) && fs.statSync(targetDb).size > 0) {
    return; // Already initialized
  }

  // Check workspace legacy location
  const legacyWorkspaceDb = path.join(app.getAppPath(), "prisma", "shop.db");
  if (fs.existsSync(legacyWorkspaceDb) && fs.statSync(legacyWorkspaceDb).size > 0) {
    try {
      fs.copyFileSync(legacyWorkspaceDb, targetDb);
      if (fs.existsSync(`${legacyWorkspaceDb}-wal`)) fs.copyFileSync(`${legacyWorkspaceDb}-wal`, `${targetDb}-wal`);
      if (fs.existsSync(`${legacyWorkspaceDb}-shm`)) fs.copyFileSync(`${legacyWorkspaceDb}-shm`, `${targetDb}-shm`);
      console.log(`[Kirana Desktop] Successfully adopted legacy workspace database to: ${targetDb}`);
    } catch (err) {
      console.error("[Kirana Desktop] Failed to adopt legacy database:", err);
    }
  }
}

/**
 * Resolves the path to the Next.js standalone server entry point.
 */
function resolveServerPath(): string {
  // 1. Check packaged resources directory
  if (process.resourcesPath) {
    const prodResourcePath = path.join(process.resourcesPath, "standalone", "server.js");
    if (fs.existsSync(prodResourcePath)) return prodResourcePath;
  }

  // 2. Check local project .next-prod standalone output
  const localProdPath = path.join(app.getAppPath(), ".next-prod", "standalone", "server.js");
  if (fs.existsSync(localProdPath)) return localProdPath;

  // 3. Fallback to .next standalone
  const defaultPath = path.join(app.getAppPath(), ".next", "standalone", "server.js");
  if (fs.existsSync(defaultPath)) return defaultPath;

  return localProdPath;
}

/**
 * Resolves migrations directory path.
 */
function resolveMigrationsPath(): string {
  if (process.resourcesPath) {
    const resPath = path.join(process.resourcesPath, "prisma", "migrations");
    if (fs.existsSync(resPath)) return resPath;
  }
  return path.join(app.getAppPath(), "prisma", "migrations");
}

async function startDesktopApp(): Promise<void> {
  const dataDir = getCanonicalDataDir();
  process.env.KIRANA_DATA_DIR = dataDir;

  // 1. Detect and adopt legacy database if canonical is empty
  adoptExistingDatabaseIfPresent(dataDir);

  const dbPath = path.join(dataDir, "shop.db");
  const migrationsDir = resolveMigrationsPath();

  // 2. Run pre-flight versioned database migrations with writer blocking & snapshot gate
  console.log("[Kirana Desktop] Running pre-flight database migrations...");
  const migrationResult = runPreFlightMigrations(dbPath, migrationsDir);

  if (!migrationResult.ok) {
    dialog.showErrorBox(
      "Kirana Database Error",
      `Failed to safely initialize or migrate the database:\n\n${migrationResult.error}\n\nThe application cannot continue to prevent data corruption.`
    );
    app.quit();
    return;
  }

  console.log(`[Kirana Desktop] Database ready. Applied ${migrationResult.appliedCount} migration(s).`);
  // 3. Find an available port on loopback
  serverPort = await findAvailablePort(3210);
  const serverPath = resolveServerPath();

  if (!fs.existsSync(serverPath)) {
    dialog.showErrorBox(
      "Missing Application Server",
      `The production server bundle was not found at:\n${serverPath}\n\nPlease run 'npm run build' before launching the desktop app.`
    );
    app.quit();
    return;
  }

  // 4. Spawn Next.js server child process using Electron's embedded Node runtime
  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    PORT: serverPort.toString(),
    HOSTNAME: "127.0.0.1",
    KIRANA_DATA_DIR: dataDir,
    KIRANA_LOW_MEMORY: process.platform === "win32" && totalmem() <= 4 * 1024 ** 3 ? "1" : "0",
    DATABASE_URL: `file:${dbPath}?connection_limit=1`,
    NEXT_CACHE_DIR: path.join(dataDir, "cache"),
    NODE_ENV: "production",
  };

  serverProcess = spawn(process.execPath, [serverPath], {
    env: serverEnv,
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProcess.stdout?.on("data", (data) => console.log(`[Server] ${data.toString().trim()}`));
  serverProcess.stderr?.on("data", (data) => console.error(`[Server ERR] ${data.toString().trim()}`));

  serverProcess.on("exit", (code) => {
    console.log(`[Kirana Desktop] Next.js server exited with code ${code}`);
    if (code !== 0 && code !== null && !installingUpdate) {
      dialog.showErrorBox("Server Terminated", `The local Kirana server stopped unexpectedly (code ${code}).`);
    }
  });

  // 5. Wait for server readiness
  const serverUrl = `http://127.0.0.1:${serverPort}`;
  try {
    await waitForServer(`${serverUrl}/api/alerts`, 30000);
  } catch (err) {
    dialog.showErrorBox("Startup Error", `Failed to connect to internal POS server within 30 seconds at ${serverUrl}`);
    app.quit();
    return;
  }

  // 6. Create Main Application Window
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    ...(process.platform === "win32" ? {
      titleBarStyle: "hidden" as const,
      titleBarOverlay: { color: "#111827", symbolColor: "#ffffff", height: 28 },
    } : {}),
    title: "Kirana POS — Milan Grocery",
    backgroundColor: "#111827",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  // Security: restrict navigation to local loopback only
  mainWindow.webContents.on("will-navigate", (event, navUrl) => {
    if (!navUrl.startsWith(`http://127.0.0.1:${serverPort}`)) {
      event.preventDefault();
      shell.openExternal(navUrl);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(`http://127.0.0.1:${serverPort}`)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.loadURL(serverUrl);
  if (updatePlatform() && !updateTimer) {
    void resumeDesktopUpdates();
    updateTimer = setInterval(() => { void refreshDesktopUpdate(); }, 5 * 60_000);
    updateTimer.unref();
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// 7. IPC Handlers
ipcMain.handle("get-app-version", () => app.getVersion());
ipcMain.handle("get-data-dir", () => process.env.KIRANA_DATA_DIR || getCanonicalDataDir());

ipcMain.handle("open-backups-folder", async () => {
  const dataDir = process.env.KIRANA_DATA_DIR || getCanonicalDataDir();
  const backupsDir = path.join(dataDir, "backups");
  await shell.openPath(backupsDir);
});

ipcMain.handle("print-receipt", async () => {
  if (!mainWindow) return { ok: false, error: "No window" };
  return new Promise((resolve) => {
    mainWindow!.webContents.print({ silent: false, printBackground: true }, (success, failureReason) => {
      if (success) resolve({ ok: true });
      else resolve({ ok: false, error: failureReason });
    });
  });
});

ipcMain.handle("export-backup-usb", async () => {
  if (!mainWindow) return { ok: false, error: "No window" };

  const selectResult = await dialog.showOpenDialog(mainWindow, {
    title: "Select External Drive or Backup Folder (3-2-1 Backup)",
    properties: ["openDirectory", "createDirectory"],
    buttonLabel: "Export Backup Here",
  });

  if (selectResult.canceled || selectResult.filePaths.length === 0) {
    return { ok: false, error: "Export cancelled by user" };
  }

  const destinationDir = selectResult.filePaths[0];

  try {
    const backupResult = await create321BackupArchive(destinationDir);
    return {
      ok: true,
      path: backupResult.filePath,
      fileName: backupResult.fileName,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || String(err),
    };
  }
});

function isUpdateWindow(event: IpcMainInvokeEvent, settingsOnly = false) {
  const frame = event.senderFrame;
  if (!mainWindow || event.sender !== mainWindow.webContents || !frame ||
      frame.processId !== event.sender.mainFrame.processId || frame.routingId !== event.sender.mainFrame.routingId) return false;
  try {
    const url = new URL(frame.url);
    return url.origin === `http://127.0.0.1:${serverPort}` && (!settingsOnly || (url.pathname === "/settings" &&
      url.searchParams.get("section") === "updates"));
  } catch {
    return false;
  }
}

function stopServerForUpdate() {
  const child = serverProcess;
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const stopped = () => {
      clearTimeout(timeout);
      serverProcess = null;
      resolve();
    };
    const timeout = setTimeout(() => {
      child.off("exit", stopped);
      reject(new Error("Kirana could not stop its local server safely. Close and reopen the app, then retry."));
    }, 10_000);
    child.once("exit", stopped);
    child.kill("SIGTERM");
  });
}

function updateError(error: unknown) {
  if (error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")) {
    return "Could not reach Kirana’s update service. Check the internet connection and try again.";
  }
  return error instanceof Error ? error.message : "Could not complete the update.";
}

function updateDirectory() {
  return path.join(getCanonicalDataDir(), "updates");
}

async function readUpdateToken() {
  const file = path.join(updateDirectory(), "github-token");
  try {
    return safeStorage.decryptString(await fs.promises.readFile(file));
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
    throw new UpdateAccessError("Kirana could not read the saved update connection. Reconnect from Settings.");
  }
}

async function rememberPreparedUpdate(update: StagedUpdate) {
  const directory = updateDirectory();
  const pending = path.join(directory, "ready.partial");
  await fs.promises.writeFile(pending, JSON.stringify({ version: update.version, digest: update.digest, name: path.basename(update.installer) }), { mode: 0o600 });
  await fs.promises.rename(pending, path.join(directory, "ready.json"));
  const previous = preparedUpdate;
  preparedUpdate = update;
  setUpdateStatus("ready", { version: update.version });
  if (previous && previous.installer !== update.installer) {
    await fs.promises.rm(previous.installer, { force: true }).catch(() => {});
  }
}

async function resumeDesktopUpdates() {
  const platform = updatePlatform();
  if (!platform) return;
  preparingUpdate = true;
  setUpdateStatus("checking");
  const directory = updateDirectory();
  const failure = await fs.promises.readFile(path.join(directory, "install-error"), "utf8").catch(() => "");
  if (failure) {
    await fs.promises.rm(path.join(directory, "install-error"), { force: true }).catch(() => {});
    dialog.showErrorBox("Kirana update stopped", failure);
  }
  try {
    const cached = JSON.parse(await fs.promises.readFile(path.join(directory, "ready.json"), "utf8"));
    const installed = app.getVersion();
    const newer = typeof cached.version === "string" && isNewerVersion(cached.version, installed);
    const expectedName = newer ? updateAssetName(cached.version, platform) : null;
    if (expectedName === cached.name && expectedName && /^[a-f0-9]{64}$/.test(cached.digest)) {
      const update = { version: cached.version, digest: cached.digest, installer: path.join(directory, expectedName) };
      await verifyStagedUpdate(update);
      preparedUpdate = update;
      setUpdateStatus("ready", { version: update.version });
    } else if (typeof cached.version === "string" && /^[0-9]+\.[0-9]+\.[0-9]+$/.test(cached.version)) {
      await fs.promises.rm(path.join(directory, updateAssetName(cached.version, platform)), { force: true });
      await fs.promises.rm(path.join(directory, "ready.json"), { force: true });
    }
  } catch {
    // A missing or damaged cache never prevents opening the shop.
  }
  preparingUpdate = false;
  await refreshDesktopUpdate();
}

function refreshDesktopUpdate(force = false) {
  if (updateCheck) return updateCheck;
  const platform = updatePlatform();
  if (!platform || preparingUpdate || installingUpdate || (!force && (updateConnectionBlocked || Date.now() - lastUpdateCheck < 30_000))) {
    return Promise.resolve();
  }
  lastUpdateCheck = Date.now();
  preparingUpdate = true;
  updateCheck = (async () => {
    if (!preparedUpdate) setUpdateStatus("checking");
    try {
      const token = await readUpdateToken();
      const update = await checkDesktopUpdate(app.getVersion(), platform, token);
      updateConnectionBlocked = false;
      if (!update || preparedUpdate?.version === update.version) {
        if (!preparedUpdate) setUpdateStatus("idle");
        return;
      }
      setUpdateStatus("downloading", { version: update.version });
      await rememberPreparedUpdate(await downloadDesktopUpdate(update, updateDirectory(), token));
    } catch (error) {
      updateConnectionBlocked = error instanceof UpdateAccessError;
      if (preparedUpdate) setUpdateStatus("ready", { version: preparedUpdate.version, message: updateError(error) });
      else setUpdateStatus(updateConnectionBlocked ? "connection-required" : "error", { message: updateError(error) });
    }
  })().finally(() => {
    preparingUpdate = false;
    updateCheck = null;
  });
  return updateCheck;
}

ipcMain.handle("get-update-status", (event) => isUpdateWindow(event) ? updateStatus : { installed: "", phase: "unsupported" });
ipcMain.handle("check-update", (event) => {
  if (isUpdateWindow(event)) void refreshDesktopUpdate(true);
  return updateStatus;
});
ipcMain.handle("update-online", (event) => {
  if (isUpdateWindow(event) && !updateConnectionBlocked) void refreshDesktopUpdate(true);
});

ipcMain.handle("connect-updates", async (event, value: unknown): Promise<UpdateAction> => {
  const platform = updatePlatform();
  if (!isUpdateWindow(event, true) || !platform) return { ok: false, error: "Open Shop settings → Updates." };
  if (preparingUpdate || installingUpdate) return { ok: false, error: "An update is already in progress." };
  const token = typeof value === "string" ? value.trim() : "";
  if (!/^github_pat_[A-Za-z0-9_]{20,250}$/.test(token)) {
    return { ok: false, error: "Enter a fine-grained GitHub token for the Kirana repository." };
  }
  preparingUpdate = true;
  try {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("Your device’s secure storage is unavailable.");
    await checkDesktopUpdate(app.getVersion(), platform, token);
    await fs.promises.mkdir(updateDirectory(), { recursive: true });
    const destination = path.join(updateDirectory(), "github-token");
    const pending = `${destination}.partial`;
    try {
      await fs.promises.writeFile(pending, safeStorage.encryptString(token), { mode: 0o600 });
      await fs.promises.rename(pending, destination);
    } finally {
      await fs.promises.rm(pending, { force: true }).catch(() => {});
    }
    updateConnectionBlocked = false;
  } catch (error) {
    return { ok: false, error: updateError(error) };
  } finally {
    preparingUpdate = false;
  }
  void refreshDesktopUpdate(true);
  return { ok: true };
});

ipcMain.handle("prepare-update-file", async (event): Promise<LocalUpdateAction> => {
  if (!mainWindow || !isUpdateWindow(event, true) || process.platform !== "win32" || !app.isPackaged) {
    return { ok: false, error: "Updates are available from Settings in the Windows desktop app." };
  }
  if (preparingUpdate || installingUpdate) return { ok: false, error: "An update is already in progress." };
  preparingUpdate = true;
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Select the Kirana Windows installer",
      properties: ["openFile"],
      filters: [{ name: "Windows installer", extensions: ["exe"] }],
    });
    if (result.canceled || !result.filePaths[0]) return { ok: true, version: null };
    const update = await prepareWindowsUpdateFile(result.filePaths[0], app.getVersion(), path.join(getCanonicalDataDir(), "updates"));
    await rememberPreparedUpdate(update);
    return { ok: true, version: update.version };
  } catch (error) {
    return { ok: false, error: updateError(error) };
  } finally {
    preparingUpdate = false;
  }
});

ipcMain.handle("install-update", async (event, version: string): Promise<UpdateAction> => {
  const platform = updatePlatform();
  if (!isUpdateWindow(event) || !platform) return { ok: false, error: "Open the Kirana desktop app to install updates." };
  const update = preparedUpdate;
  if (!update || update.version !== version || preparingUpdate || installingUpdate) {
    return { ok: false, error: "Download the available update first." };
  }

  installingUpdate = true;
  setUpdateStatus("installing", { version });
  mainWindow?.setEnabled(false);
  let serverStopped = false;
  let macApplication: Awaited<ReturnType<typeof stageMacApplication>> | undefined;
  const installedMacApp = path.resolve(process.resourcesPath, "../..");
  try {
    try {
      await verifyStagedUpdate(update);
    } catch (error) {
      preparedUpdate = null;
      await fs.promises.rm(path.join(updateDirectory(), "ready.json"), { force: true }).catch(() => {});
      throw error;
    }
    if (platform === "darwin") macApplication = await stageMacApplication(update.installer, installedMacApp, version);
    await stopServerForUpdate();
    serverStopped = true;
    const dataDir = getCanonicalDataDir();
    try {
      createUpdateSnapshot(path.join(dataDir, "shop.db"), path.join(dataDir, "backups"));
    } catch (error) {
      console.error("[Kirana Desktop] Pre-update backup failed:", error);
      throw new Error("The automatic backup failed. The update was stopped before installation.");
    }
    if (macApplication) {
      await launchMacUpdate(installedMacApp, macApplication.working, macApplication.staged, path.join(updateDirectory(), "install-error"), process.pid);
    } else {
      const installer = spawn(update.installer, ["/S", "--updated", "--force-run"], {
        detached: true, stdio: "ignore", windowsHide: true,
      });
      await new Promise<void>((resolve, reject) => {
        installer.once("spawn", resolve);
        installer.once("error", reject);
      });
      installer.unref();
    }
    setImmediate(() => app.quit());
    return { ok: true };
  } catch (error) {
    installingUpdate = false;
    if (macApplication) await fs.promises.rm(macApplication.working, { recursive: true, force: true }).catch(() => {});
    mainWindow?.setEnabled(true);
    const message = updateError(error);
    setUpdateStatus(preparedUpdate ? "ready" : "error", { version: preparedUpdate?.version, message });
    if (serverStopped) {
      dialog.showErrorBox("Kirana update stopped", `${message} Kirana will reopen so you can keep using it.`);
      app.relaunch();
      setImmediate(() => app.quit());
    }
    return { ok: false, error: message };
  }
});

// 8. Lifecycle & Clean Shutdown
app.whenReady().then(startDesktopApp);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (serverProcess) {
    console.log("[Kirana Desktop] Shutting down Next.js server cleanly...");
    serverProcess.kill("SIGTERM");
    serverProcess = null;
  }
});
