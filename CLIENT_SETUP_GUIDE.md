# Kirana POS — Client Operations & Hardware Setup Guide

> **Welcome to Kirana POS** — an offline-first retail counter billing, inventory, and customer khata management system designed specifically for grocery and retail stores.

---

## 1. Quick Installation

### Windows (10 or 11)
1. Download `Kirana-POS-vX.X.X-Windows-Setup.exe` from your GitHub Releases page.
2. Double-click the installer. Follow the setup wizard (default options are recommended).
3. A **Kirana POS** shortcut will appear on your Desktop and Start Menu.
4. Click the icon to launch the POS counter.

Kirana automatically uses a smaller database cache on Windows computers with 4 GB of RAM or less. Pricing and checkout run on the shop computer and work offline.

### macOS (Apple Silicon M1/M2/M3/M4 or Intel)
1. Download the installer matching your Mac model:
   * **Apple Silicon (M1, M2, M3, M4):** `Kirana-POS-vX.X.X-macOS-AppleSilicon-M1-M2-M3.dmg`
   * **Intel Mac (Older Macs):** `Kirana-POS-vX.X.X-macOS-Intel.dmg`
2. Open the `.dmg` file and drag **Kirana POS** into your **Applications** folder.
3. Launch **Kirana POS** from Applications or Spotlight (`Cmd + Space`).
   *(On macOS Sequoia / modern macOS, Apple blocks unnotarized apps without an "Open Anyway" button. Simply run this 1-liner in Terminal to authorize it permanently:*
   ```bash
   xattr -cr "/Applications/Kirana POS.app" && codesign --force --deep --sign - "/Applications/Kirana POS.app"
   ```
   *)*

---

## 2. Hardware Setup

### 1. USB Barcode Scanner
* **Setup:** Simply plug the USB cable of your handheld barcode scanner into any USB port on your computer.
* **Compatibility:** All standard USB/Bluetooth handheld barcode scanners (such as Honeywell, Zebra, TVS, Datalogic, or generic 1D/2D laser scanners) work immediately out-of-the-box in keyboard wedge (HID) mode.
* **Usage:** Scan any barcode while on the counter screen. The item is instantly looked up and added to the active bill.

### 2. Thermal Receipt Printer
* **Supported Paper Sizes:** Standard 58mm (compact rolls), 76mm, or 80mm (wide rolls) ESC/POS thermal printers.
* **Driver Installation:** Install the manufacturer's printer driver on Windows or macOS so the printer appears in your system printer list.
* **Paper Width Setting:** In Kirana, go to **Reports → Receipts** and choose your roll width (58mm, 76mm, or 80mm).
* **Printing:** At checkout, clicking **Charge & Print Receipt** (`F4`) prints directly to your thermal printer.

---

## 3. Data Protection & The 3-2-1 Backup Rule

Kirana is built on the strict **3-2-1 Data Safety Standard**:

* **3 Copies:** Live database + automatic local daily snapshots + external media copy.
* **2 Media Types:** Internal SSD + removable USB thumb drive or external hard drive.
* **1 Off-site Copy:** Periodic copy kept outside the physical store.

### Where Your Data Lives (Update-Proof Location)
Your store data is completely separate from the application program files so that updating software never touches your sales or khata:
* **macOS:** `~/Library/Application Support/Kirana/`
* **Windows:** `%APPDATA%\Kirana\` (e.g. `C:\Users\<YourUser>\AppData\Roaming\Kirana\`)

### How to Export a 3-2-1 Backup to a USB Drive
1. Insert a USB flash drive into your shop computer.
2. In Kirana, open **Reports → Backup** (enter your owner PIN if locked).
3. Click **Export to USB Drive**.
4. Select your USB drive folder and click **Export Backup Here**.
5. Kirana creates a verified `.kirana` archive bundling:
   * SQLite database (`shop.db`)
   * All vendor invoice photos (`data/bill-photos`)
   * All custom product images (`uploads/products`)
   * Integrity manifest with SHA-256 checksums

---

## 4. Disaster Recovery Procedure

If a computer hard drive fails, is replaced, or you move to a new machine:

### Restoring via the Application UI
1. Install Kirana on the new computer.
2. In **Reports → Backup**, select your backup archive.
3. The system verifies database integrity, safely quarantines any existing data, and restores all tables, khata debts, and photos.

### Standalone Emergency Recovery CLI (Without Starting App)
If the operating system or browser cannot start, a technician can restore the store data with one terminal command:
```bash
node scripts/recover-db.mjs "/path/to/your/kirana-321-backup-YYYY-MM-DD.kirana"
```
The recovery tool:
* Checks the SHA-256 archive checksum.
* Quarantines corrupted files to `quarantine/`.
* Wipes any incomplete SQLite sidecars (`.db-wal`, `.db-shm`).
* Verifies `PRAGMA integrity_check` on the restored database.
* Prints a summary of restored products, customers, and bills.

---

## 5. Software Updates

1. Save a fresh backup from **Shop settings → Backups** and keep a copy off the shop computer.
2. Close Kirana and run the installer for your computer.
3. On first boot of the new version:
   * Kirana **blocks all writers** and takes an automatic safety snapshot (`pre-migration-<timestamp>.db`).
   * Applies any new database columns cleanly via versioned migrations.
   * If any migration error occurs, it rolls back to the pre-migration snapshot automatically.
   * Your customer khata, cash drawer history, and active inventory remain 100% intact.
4. Before opening the till, check the last receipt, one customer balance, and one stock count. Verify barcode scanning and receipt printing with the shop's actual hardware.
