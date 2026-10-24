#!/usr/bin/env bash
# Install Milan Grocery as macOS **launchd** LaunchAgents — the macOS
# counterpart of install-service.sh (systemd/Linux). Two agents:
#
#   com.milan-grocery.app     → HTTPS app server (scripts/phone.mjs --prod,
#                               port 3443) starts at login, restarts on crash
#   com.milan-grocery.backup  → nightly database snapshot at 21:30
#                               (scripts/backup-cli.mjs, keep-newest-30)
#
#   bash scripts/install-launchd.sh           # install + start now
#   bash scripts/install-launchd.sh --remove  # stop + uninstall
#
# Requires a production build first:  npm run build
set -euo pipefail

AGENT_DIR="${HOME}/Library/LaunchAgents"
LOG_DIR="${HOME}/Library/Logs"
APP_ID="com.milan-grocery.app"
BACKUP_ID="com.milan-grocery.backup"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_BIN="$(command -v node)" || { echo "node not found in PATH" >&2; exit 1; }
NODE_DIR="$(dirname "${NODE_BIN}")"
# launchd gives agents a minimal PATH — npx / mkcert live next to node.
AGENT_PATH="${NODE_DIR}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
mkdir -p "$AGENT_DIR" "$LOG_DIR"

if [[ "${1:-}" == "--remove" ]]; then
  launchctl bootout "gui/${UID}/${APP_ID}" 2>/dev/null || true
  launchctl bootout "gui/${UID}/${BACKUP_ID}" 2>/dev/null || true
  rm -f "${AGENT_DIR}/${APP_ID}.plist" "${AGENT_DIR}/${BACKUP_ID}.plist"
  echo "Removed Milan Grocery launch agents."
  exit 0
fi

if [[ ! -f "${REPO_DIR}/.next-prod/BUILD_ID" ]]; then
  echo "No production build found (.next-prod). Run:  npm run build" >&2
  exit 1
fi

cat > "${AGENT_DIR}/${APP_ID}.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${APP_ID}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${REPO_DIR}/scripts/phone.mjs</string>
    <string>--prod</string>
  </array>
  <key>WorkingDirectory</key><string>${REPO_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${AGENT_PATH}</string>
    <key>NODE_ENV</key><string>production</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>${LOG_DIR}/milan-grocery-app.log</string>
  <key>StandardErrorPath</key><string>${LOG_DIR}/milan-grocery-app.log</string>
</dict>
</plist>
PLIST

cat > "${AGENT_DIR}/${BACKUP_ID}.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${BACKUP_ID}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>--import</string>
    <string>${REPO_DIR}/scripts/register-alias.mjs</string>
    <string>${REPO_DIR}/scripts/backup-cli.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>${REPO_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${AGENT_PATH}</string>
    <key>NODE_ENV</key><string>production</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key><integer>21</integer>
    <key>Minute</key><integer>30</integer>
  </dict>
  <key>StandardOutPath</key><string>${LOG_DIR}/milan-grocery-backup.log</string>
  <key>StandardErrorPath</key><string>${LOG_DIR}/milan-grocery-backup.log</string>
</dict>
</plist>
PLIST

# Reload: bootout ignores agents that aren't loaded yet, so this is idempotent.
launchctl bootout "gui/${UID}/${APP_ID}" 2>/dev/null || true
launchctl bootout "gui/${UID}/${BACKUP_ID}" 2>/dev/null || true
launchctl bootstrap "gui/${UID}" "${AGENT_DIR}/${APP_ID}.plist"
launchctl bootstrap "gui/${UID}" "${AGENT_DIR}/${BACKUP_ID}.plist"

echo "Installed and started:"
echo "  app    → https://$(ipconfig getifaddr en0 2>/dev/null || echo localhost):3443  (starts at login, restarts on crash)"
echo "  backup → nightly 21:30 snapshot into ${REPO_DIR}/backups/"
echo "Logs: ${LOG_DIR}/milan-grocery-app.log, milan-grocery-backup.log"
echo "Remove anytime with:  bash scripts/install-launchd.sh --remove"
