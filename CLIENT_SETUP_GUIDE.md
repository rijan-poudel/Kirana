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

### Rehearse recovery on a spare Windows PC or test VM
1. At closing, record a recent receipt number and total, one stock quantity, and one khata balance. Export a fresh `.kirana` archive to USB.
2. Install the same Kirana version on a spare PC or test VM. With Kirana closed there, have a technician restore the USB archive using the command below. It writes to the target computer’s Kirana data folder.
3. Open Kirana on the test computer. Match the receipt in **Reports**, the quantity in **Stock**, and the balance in **Khata** against the values recorded at export. Open a vendor bill photo if the backup includes one.

### Standalone Emergency Recovery CLI (Without Starting App)
If the operating system or browser cannot start, a technician can restore the store data with one terminal command:
```bash
node --import ./scripts/register-alias.mjs scripts/recover-db.mjs "/path/to/your/kirana-321-backup-YYYY-MM-DD.kirana"
```
Run this from the Kirana source folder with its dependencies installed. Set `KIRANA_DATA_DIR` to the target installation’s data folder first. On Windows PowerShell, run `$env:KIRANA_DATA_DIR = Join-Path $env:APPDATA 'Kirana'`.

The recovery tool:
* Checks the SHA-256 archive checksum.
* Quarantines corrupted files to `quarantine/`.
* Wipes any incomplete SQLite sidecars (`.db-wal`, `.db-shm`).
* Verifies `PRAGMA integrity_check` on the restored database.
* Prints a summary of restored products, customers, and bills.

---

## 5. Software Updates

On Windows, open **Shop settings → Updates** and click **Install update** when a release is available. For a private or offline release, keep the new Windows installer and its `SHA256SUMS.txt` together. Click **Install update file** and select the installer.

Kirana verifies the installer, closes the local sales server, and saves a verified database backup in the shop’s backups folder before starting the installer. After the update, Kirana reopens and applies any database changes. A failed backup stops the install. A failed database migration rolls back its changes and keeps the backup.

For the first upgrade from a version without the Updates screen, open the supplied installer once. Kirana automatically snapshots the existing database before applying its first-launch migrations.

To rehearse an update, use the restored copy on the test computer. Install the available update from **Shop settings → Updates**, confirm that Kirana reopens on its own, and check that the sidebar shows the new version. Repeat the receipt, stock, and khata checks. Before updating the shop PC, finish the current sale and export a fresh USB backup.
