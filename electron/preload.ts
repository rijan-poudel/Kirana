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
  getUpdateStatus: () => Promise<UpdateStatus>;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;
  notifyUpdateOnline: () => Promise<void>;
  connectUpdates: (token: string) => Promise<UpdateAction>;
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
  getUpdateStatus: () => ipcRenderer.invoke("get-update-status"),
  onUpdateStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatus) => callback(status);
    ipcRenderer.on("desktop-update-status", listener);
    return () => ipcRenderer.removeListener("desktop-update-status", listener);
  },
  notifyUpdateOnline: () => ipcRenderer.invoke("update-online"),
  connectUpdates: (token) => ipcRenderer.invoke("connect-updates", token),
  prepareUpdateFile: () => ipcRenderer.invoke("prepare-update-file"),
  installUpdate: (version) => ipcRenderer.invoke("install-update", version),
  getDataDir: () => ipcRenderer.invoke("get-data-dir"),
  openBackupsFolder: () => ipcRenderer.invoke("open-backups-folder"),
  printReceipt: () => ipcRenderer.invoke("print-receipt"),
  exportBackupToUSB: () => ipcRenderer.invoke("export-backup-usb"),
};

contextBridge.exposeInMainWorld("kiranaDesktop", desktopAPI);
