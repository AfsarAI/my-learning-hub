#!/usr/bin/env bash
set -euo pipefail

SERVICE_FILE="${HOME}/.config/systemd/user/mlh-desktop-monitor.service"
BRIDGE_UUID="mlh-focus-bridge@mylearninghub.local"
BRIDGE_DEST="${HOME}/.local/share/gnome-shell/extensions/${BRIDGE_UUID}"

systemctl --user disable --now mlh-desktop-monitor.service 2>/dev/null || true
rm -f "${SERVICE_FILE}"
systemctl --user daemon-reload 2>/dev/null || true

if command -v gnome-extensions >/dev/null 2>&1; then
  gnome-extensions disable "${BRIDGE_UUID}" 2>/dev/null || true
fi

if [[ "${1:-}" == "--purge" ]]; then
  rm -rf "${HOME}/.config/mlh-monitor" "${BRIDGE_DEST}"
  echo "Removed service, config, and GNOME focus bridge."
else
  echo "Removed mlh-desktop-monitor.service. (Run './uninstall.sh --purge' to also delete config & GNOME bridge.)"
fi
