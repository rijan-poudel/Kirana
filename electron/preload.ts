import { contextBridge, ipcRenderer } from "electron";

/**
 * Secure Preload Script for Kirana Desktop.
 * Exposes a minimal, tightly-scoped API surface to the Next.js renderer via contextBridge.
 * Full context isolation is maintained (nodeIntegration: false, contextIsolation: true).
 */

export interface KiranaDesktopAPI {
  isDesktop: boolean;
  getAppVersion: () => Promise<string>;
  getDataDir: () => Promise<string>;
  openBackupsFolder: () => Promise<void>;
  printReceipt: () => Promise<{ ok: boolean; error?: string }>;
  exportBackupToUSB: () => Promise<{ ok: boolean; path?: string; fileName?: string; error?: string }>;
}

const desktopAPI: KiranaDesktopAPI = {
  isDesktop: true,
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  getDataDir: () => ipcRenderer.invoke("get-data-dir"),
  openBackupsFolder: () => ipcRenderer.invoke("open-backups-folder"),
  printReceipt: () => ipcRenderer.invoke("print-receipt"),
  exportBackupToUSB: () => ipcRenderer.invoke("export-backup-usb"),
};

contextBridge.exposeInMainWorld("kiranaDesktop", desktopAPI);
