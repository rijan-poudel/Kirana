#!/usr/bin/env bash
# Install the production server or its optional nightly backup timer for this checkout.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
app_unit=milan-grocery.service
backup_unit=milan-grocery-backup.service
timer=milan-grocery-backup.timer

case "${1:-}" in
  --remove)
    for unit in "$timer" "$app_unit"; do
      if [[ -f "$unit_dir/$unit" ]]; then systemctl --user disable --now "$unit"; fi
    done
    rm -f "$unit_dir/$app_unit" "$unit_dir/$backup_unit" "$unit_dir/$timer"
    systemctl --user daemon-reload
    exit 0 ;;
  ""|--backup-timer) ;;
  *) echo "Usage: bash scripts/install-service.sh [--backup-timer|--remove]" >&2; exit 2 ;;
esac

node_path=$(type -P node)
# WorkingDirectory takes the whole line; ExecStart tokenizes quoted arguments.
# Double systemd specifiers in both paths and escape special executable characters.
if [[ $root == *$'\n'* || $root == *$'\r'* || $node_path == *$'\n'* || $node_path == *$'\r'* ]]; then
  echo "A systemd service path cannot contain a line break." >&2
  exit 1
fi
working_dir=${root//%/%%}
node_arg=${node_path//%/%%}
node_arg=${node_arg//\\/\\\\}
node_arg=${node_arg//\"/\\\"}
node_arg=${node_arg//\$/\$\$}

install_service() {
  local unit=$1 line
  local staged
  staged=$(mktemp "$unit_dir/.$unit.XXXXXX")
  while IFS= read -r line || [[ -n $line ]]; do
    case "$line" in
      WorkingDirectory=@CHECKOUT@) printf 'WorkingDirectory=%s\n' "$working_dir" ;;
      ExecStart=@NODE@*) printf 'ExecStart="%s"%s\n' "$node_arg" "${line#ExecStart=@NODE@}" ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < "$root/scripts/$unit" > "$staged"
  mv -- "$staged" "$unit_dir/$unit"
}

mkdir -p "$unit_dir"
if [[ ${1:-} == --backup-timer ]]; then
  install_service "$backup_unit"
  cp "$root/scripts/$timer" "$unit_dir/$timer"
  systemctl --user daemon-reload
  systemctl --user enable --now "$timer"
else
  (cd "$root" && "$node_path" node_modules/next/dist/bin/next build)
  install_service "$app_unit"
  systemctl --user daemon-reload
  systemctl --user enable --now "$app_unit"
fi
