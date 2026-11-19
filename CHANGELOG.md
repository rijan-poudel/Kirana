# Release notes

## v1.1.1 — Stable v1

### Daily shop work

- Unified wholesale billing with configured selling packs, readable prices, discounts, held bills and interrupted-sale recovery.
- Clearer stock, purchase bills, customer accounts, supplier advances, deliveries, reports and closing screens.
- English and Nepali shop setup with receipt branding and a live preview.
- Faster searches and progressively loaded lists while totals and exports cover all matching records.

### Usability

- Responsive phone, tablet and desktop layouts with larger touch controls and accessible keyboard navigation.
- Rounded bill rows, immediate financial totals, steady controls and floating notifications that clear checkout.
- Improved form validation, focus recovery, saved drafts and empty-state actions.
- Consistent light/dark themes and initial rendering in the saved language.

### Desktop distribution

- macOS Apple Silicon disk image and Windows x64 setup wizard.
- Application, installer, dependency lock and tag versions checked together before release.
- Full shop workflow verification and both platform builds must pass before publication.
- Existing-installation upgrade tests verify both packaged apps before publication.
- Installers are staged in a draft release and published together with SHA-256 checksums, avoiding Actions artifact-storage limits.
- Backup extraction resolves its destination before checking archive boundaries, allowing valid relative destinations on Windows as well as macOS.

Save a full backup before upgrading. Existing shop data remains in the persistent Kirana app data folder. Intel macOS builds are not provided. Physical cameras, USB scanners and receipt printers require checks on the shop's own hardware.

### Release verification

The local release check passed all 29 core suites, Electron compilation, the optimized production build, TypeScript checking and 181 browser checks across all seven workflow groups. Twelve browser cases were skipped because they apply to other fixture groups; proprietary-data verification skipped without private fixtures. Release version consistency and GitHub Actions workflow validation also passed. Packaged macOS and Windows upgrade verification runs on their respective release runners before publication.
