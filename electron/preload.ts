import { contextBridge, ipcRenderer } from "electron";
import type { LocalUpdateAction, UpdateAction, UpdateStatus } from "./update-types";

/**
 * Secure Preload Script for Kirana Desktop.
 * Exposes a minimal, tightly-scoped API surface to the Next.js renderer via contextBridge.
 * Full context isolation is maintained (nodeIntegration: false, contextIsolation: true).
 */

export interface KiranaDesktopAPI {
  isDesktop: boolean;
  hasWindowsCaption: boolean;
  getAppVersion: () => Promise<string>;
  checkForUpdate: () => Promise<UpdateStatus>;
  prepareUpdate: (version: string) => Promise<UpdateAction>;
  prepareUpdateFile: () => Promise<LocalUpdateAction>;
  installUpdate: (version: string) => Promise<UpdateAction>;
  getDataDir: () => Promise<string>;
  openBackupsFolder: () => Promise<void>;
  printReceipt: () => Promise<{ ok: boolean; error?: string }>;
  exportBackupToUSB: () => Promise<{ ok: boolean; path?: string; fileName?: string; error?: string }>;
}

const desktopAPI: KiranaDesktopAPI = {
  isDesktop: true,
  hasWindowsCaption: process.platform === "win32",
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  checkForUpdate: () => ipcRenderer.invoke("check-update"),
  prepareUpdate: (version) => ipcRenderer.invoke("prepare-update", version),
  prepareUpdateFile: () => ipcRenderer.invoke("prepare-update-file"),
  installUpdate: (version) => ipcRenderer.invoke("install-update", version),
  getDataDir: () => ipcRenderer.invoke("get-data-dir"),
  openBackupsFolder: () => ipcRenderer.invoke("open-backups-folder"),
  printReceipt: () => ipcRenderer.invoke("print-receipt"),
  exportBackupToUSB: () => ipcRenderer.invoke("export-backup-usb"),
};

contextBridge.exposeInMainWorld("kiranaDesktop", desktopAPI);
