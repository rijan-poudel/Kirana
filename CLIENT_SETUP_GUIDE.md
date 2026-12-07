# Kirana POS — Client Operations & Hardware Setup Guide

Use this guide to install Kirana POS on the shop computer, set up a scanner and receipt printer, and recover the shop’s wholesale records.

## Nepal electronic billing and IRD enlistment

**Deployment status.** Use this build for internal shop records. Issue each required customer invoice through the shop’s authorized process. Entering a PAN in the shop profile identifies the shop on its receipt. Older releases offered a tax invoice checkbox. Preserve those historical records and reconcile them with the shop’s tax records before making a correction.

### Preparing the application

1. **Producer or authorized distributor.** Identify the legal entity, PAN, exact product name and version, front end, back end and delivery model. Schedule 1 of the Electronic Billing Procedure sets out the producer’s declaration and supporting documents, including PAN, firm or company registration and tax clearance. Sign only after the release meets the applicable requirements.
2. **Product review.** Prepare the installer, requirements, design, architecture and user manual for the same version. Demonstrate the evidence below on a clean installation and on a restored database. Record the resulting IRD listing reference against that version.
3. **Merchant permission.** The listed supplier provides the Schedule 2 letter. The taxpayer applies to their registered tax office under Schedule 3 with the applicable attachments and branch details. Keep the office’s Schedule 4 permission with the shop’s deployment records. Confirm the current forms, applicable notices and CBMS obligations with that office.

### PAN-only shop workflow

Record the shop’s nine-digit PAN in setup. Save a business buyer’s PAN and address in Khata before checkout. Checkout and settled deliveries allocate a number within the Nepal fiscal year and save the seller, buyer, items and payment amounts as they stood at the sale. A vendor’s VAT invoice can still be recorded as a purchase.

Correct an unsaved cart directly. For a completed sale, open Recent bills, select the sale and enter the cancellation reason. The original stays in Reports → PAN sales register with the reason. Check any physical refund separately, then enter the replacement sale with a fresh number. Use Return items for a partial return. Historical VAT-marked sales are read-only.

Print through Kirana to record the print request. The first request for a new record produces an original. Subsequent requests produce numbered copies. A printer failure or a dismissed print dialog consumes the request number. Older records with unknown print history start as copies. Reconcile these internal records to the shop’s authorized PAN bills until enlistment and merchant permission are established. Download the full register in CSV or XML, or open the print view and save it as PDF, for the selected Nepal dates to review original values, cancellations, print counts and recorded shift attribution.

### Identify the person using each till

In **Settings → Owner access**, set the owner PIN and add a named counter operator with a personal 6–8 digit PIN. Adding the first account activates sign-in for new sales, delivery settlements, returns, cancellations and receipt print requests across the shop. On each till, select **Counter operator** and sign in. Sign out before handing the till to someone else. An operator session lasts eight hours. Switching operators clears any owner unlock on that browser. Cancellation and returns still use the existing owner controls.

The sale keeps its original operator. A cancellation records the person who cancelled it, each print request has its own audit entry, and the register exports the most recent print operator. Before enrolment, older cashier names may come from a shift and do not establish individual sign-in. To revoke access, disable the account under Owner access. Resetting the operator PIN also revokes existing sessions.

### Evidence for a fiscal release

| Area | Demonstration required before release |
| --- | --- |
| Invoice and tax | Review the non-VAT Schedule 6 layout against the shop’s registration. Check buyer and seller PAN, payment method, units, discounts, total in words and signature space. |
| Numbering and reprints | Demonstrate fiscal-year serial numbers across two tills and year rollover, one original, and marked copies with a stored and printed copy count. |
| Corrections and returns | Preserve the original. Demonstrate cancellation with reason, linked correction or credit note, stock and khata reconciliation, and a printable history. Restrict destructive changes across the complete fiscal data model. |
| Inspection | Demonstrate Schedule 5 master bill and Schedule 6 sales reports, user activity logs, data exports, fiscal-year backups of records and logs, and recovery without reusing an issued number. |
| CBMS and hosting | Verify the applicable IRD API, transmission timing, duplicate handling and reconciliation. Test a connection loss without claiming successful submission. Review the actual server location and access arrangements against section 7 for hosted installations. |

Retain the software listing and office permission for the exact version and branch. The register records local print requests. The register includes the available Schedule 5 fields. IRD review of the statutory formats and operator controls, CBMS integration and office acceptance remain outstanding.

Use the [IRD Electronic Billing Procedure](https://ird.gov.np/content/5490/tax-laws-16910453028/), [IRD enlistment list](https://ird.gov.np/content/9368/notice-17599213073/), [CBMS developer documentation](https://ird.gov.np/content/9052/cbmsapitechnicaldocumentfor/) and [IRD transmission notice](https://ird.gov.np/content/13488/cbms-notice-01-04/) for the review. The linked list is a dated publication. Verify the current listing for the exact producer, product and version.

## Nepal electronic billing and IRD enlistment

**Deployment status.** Use this build for internal shop records. Issue each required customer invoice through the shop’s authorized process. Entering a PAN in the shop profile identifies the shop on its receipt. Older releases offered a tax invoice checkbox. Preserve those historical records and reconcile them with the shop’s tax records before making a correction.

### Preparing the application

1. **Producer or authorized distributor.** Identify the legal entity, PAN, exact product name and version, front end, back end and delivery model. Schedule 1 of the Electronic Billing Procedure sets out the producer’s declaration and supporting documents, including PAN, firm or company registration and tax clearance. Sign only after the release meets the applicable requirements.
2. **Product review.** Prepare the installer, requirements, design, architecture and user manual for the same version. Demonstrate the evidence below on a clean installation and on a restored database. Record the resulting IRD listing reference against that version.
3. **Merchant permission.** The listed supplier provides the Schedule 2 letter. The taxpayer applies to their registered tax office under Schedule 3 with the applicable attachments and branch details. Keep the office’s Schedule 4 permission with the shop’s deployment records. Confirm the current forms, applicable notices and CBMS obligations with that office.

### PAN-only shop workflow

Record the shop’s nine-digit PAN in setup. Save a business buyer’s PAN and address in Khata before checkout. Checkout and settled deliveries allocate a number within the Nepal fiscal year and save the seller, buyer, items and payment amounts as they stood at the sale. A vendor’s VAT invoice can still be recorded as a purchase.

Correct an unsaved cart directly. For a completed sale, open Recent bills, select the sale and enter the cancellation reason. The original stays in Reports → PAN sales register with the reason. Check any physical refund separately, then enter the replacement sale with a fresh number. Use Return items for a partial return. Historical VAT-marked sales are read-only.

Print through Kirana to record the print request. The first request for a new record produces an original. Subsequent requests produce numbered copies. A printer failure or a dismissed print dialog consumes the request number. Older records with unknown print history start as copies. Reconcile these internal records to the shop’s authorized PAN bills until enlistment and merchant permission are established. Download the full register in CSV or XML, or open the print view and save it as PDF, for the selected Nepal dates to review original values, cancellations, print counts and recorded shift attribution.

### Identify the person using each till

In **Settings → Owner access**, set the owner PIN and add a named counter operator with a personal 6–8 digit PIN. Adding the first account activates sign-in for new sales, delivery settlements, returns, cancellations and receipt print requests across the shop. On each till, select **Counter operator** and sign in. Sign out before handing the till to someone else. An operator session lasts eight hours. Switching operators clears any owner unlock on that browser. Cancellation and returns still use the existing owner controls.

The sale keeps its original operator. A cancellation records the person who cancelled it, each print request has its own audit entry, and the register exports the most recent print operator. Before enrolment, older cashier names may come from a shift and do not establish individual sign-in. To revoke access, disable the account under Owner access. Resetting the operator PIN also revokes existing sessions.

### Evidence for a fiscal release

| Area | Demonstration required before release |
| --- | --- |
| Invoice and tax | Review the non-VAT Schedule 6 layout against the shop’s registration. Check buyer and seller PAN, payment method, units, discounts, total in words and signature space. |
| Numbering and reprints | Demonstrate fiscal-year serial numbers across two tills and year rollover, one original, and marked copies with a stored and printed copy count. |
| Corrections and returns | Preserve the original. Demonstrate cancellation with reason, linked correction or credit note, stock and khata reconciliation, and a printable history. Restrict destructive changes across the complete fiscal data model. |
| Inspection | Demonstrate Schedule 5 master bill and Schedule 6 sales reports, user activity logs, data exports, fiscal-year backups of records and logs, and recovery without reusing an issued number. |
| CBMS and hosting | Verify the applicable IRD API, transmission timing, duplicate handling and reconciliation. Test a connection loss without claiming successful submission. Review the actual server location and access arrangements against section 7 for hosted installations. |

Retain the software listing and office permission for the exact version and branch. The register records local print requests. The register includes the available Schedule 5 fields. IRD review of the statutory formats and operator controls, CBMS integration and office acceptance remain outstanding.

Use the [IRD Electronic Billing Procedure](https://ird.gov.np/content/5490/tax-laws-16910453028/), [IRD enlistment list](https://ird.gov.np/content/9368/notice-17599213073/), [CBMS developer documentation](https://ird.gov.np/content/9052/cbmsapitechnicaldocumentfor/) and [IRD transmission notice](https://ird.gov.np/content/13488/cbms-notice-01-04/) for the review. The linked list is a dated publication. Verify the current listing for the exact producer, product and version.

---

## 1. Quick Installation

### Windows (10 or 11)
1. Download `Kirana-POS-vX.X.X-Windows-Setup.exe` from your GitHub Releases page.
2. Double-click the installer. Follow the setup wizard (default options are recommended).
3. A **Kirana POS** shortcut will appear on your Desktop and Start Menu.
4. Click the icon to launch the POS counter.

Kirana automatically uses a smaller database cache on Windows computers with 4 GB of RAM or less. Pricing and checkout run on the shop computer and work offline.

### macOS on Apple Silicon

1. Download the file ending in `-macOS-AppleSilicon.dmg` from the [Kirana release](https://github.com/rijan-poudel/Kirana/releases/latest). The release lists the version and includes `SHA256SUMS.txt`.
2. Open the disk image, drag **Kirana POS** into **Applications**, then open it from there. The current release supports M-series Macs.
3. If macOS blocks the app, check the download against the release checksum and contact the person who maintains the shop computer before continuing.

---

## 2. Hardware Setup

### 1. USB Barcode Scanner
* **Setup:** Simply plug the USB cable of your handheld barcode scanner into any USB port on your computer.
* **Compatibility:** Use keyboard wedge (HID) mode. Test the scanner with a barcode assigned to a product in Stock.
* **Usage:** Scan any barcode while on the counter screen. The item is instantly looked up and added to the active bill.

### 2. Thermal Receipt Printer
* **Supported Paper Sizes:** Standard 58mm (compact rolls), 76mm, or 80mm (wide rolls) ESC/POS thermal printers.
* **Driver Installation:** Install the manufacturer's printer driver on Windows or macOS so the printer appears in your system printer list.
* **Paper Width Setting:** In Kirana, go to **Shop settings → Receipts & payment QR** and choose your roll width (58mm, 76mm, or 80mm).
* **Printing:** At checkout, use the receipt print action and select the installed printer if prompted.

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
2. In Kirana, open **Shop settings → Backups** (enter your owner PIN if locked).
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
2. Install the same Kirana version on a spare PC or test VM. With Kirana closed there, have a technician restore the USB archive using the command below. It writes into a new folder under `recovery/` and prints the recovered database path.
3. Point the test instance at the recovered directory and open Kirana. Reconcile the latest issued bill number, cancellations and print counts. Match the receipt in **Reports**, the quantity in **Stock**, and the balance in **Khata** against the values recorded at export. Open a vendor bill photo if the backup includes one.

### Standalone Emergency Recovery CLI (Without Starting App)
On a working recovery computer, a technician can extract and verify a full archive without starting Kirana:
```bash
node --import ./scripts/register-alias.mjs scripts/recover-db.mjs "/path/to/your/kirana-321-backup-YYYY-MM-DD.kirana"
```
Run this from the Kirana source folder with its dependencies installed. Set `KIRANA_DATA_DIR` to the target installation’s data folder first. On Windows PowerShell, run `$env:KIRANA_DATA_DIR = Join-Path $env:APPDATA 'Kirana'`.

The recovery tool:
* Checks the archived database against the size and SHA-256 checksum in the manifest.
* Extracts the archive into its own recovery directory. The live books stay available for reconciliation.
* Verifies `PRAGMA integrity_check` on the restored database.
* Checks the product, customer, transaction, stock movement, bill photo and product image counts against the manifest. Prints the recovered database path for reconciliation.

---

## 5. Software Updates

On Windows, open **Shop settings → Updates** and click **Install update** when a release is available. For a private or offline release, keep the new Windows installer and its `SHA256SUMS.txt` together. Click **Install update file** and select the installer.

Kirana verifies the installer, closes the local sales server, and saves a verified database backup in the shop’s backups folder before starting the installer. After the update, Kirana reopens and applies any database changes. A failed backup stops the install. A failed database migration rolls back its changes and keeps the backup.

For the first upgrade from a version without the Updates screen, open the supplied installer once. Kirana automatically snapshots the existing database before applying its first-launch migrations.

To rehearse an update, use the restored copy on the test computer. Install the available update from **Shop settings → Updates**, confirm that Kirana reopens on its own, and check that the sidebar shows the new version. Repeat the receipt, stock, and khata checks. Before updating the shop PC, finish the current sale and export a fresh USB backup.
