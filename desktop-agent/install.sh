#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_SRC="${SCRIPT_DIR}/mlh_desktop_agent.py"
CONFIG_DIR="${HOME}/.config/mlh-monitor"
CONFIG_FILE="${CONFIG_DIR}/config.json"
SYSTEMD_DIR="${HOME}/.config/systemd/user"
SERVICE_FILE="${SYSTEMD_DIR}/mlh-desktop-monitor.service"
BRIDGE_UUID="mlh-focus-bridge@mylearninghub.local"
BRIDGE_SRC="${SCRIPT_DIR}/gnome-window-bridge"
BRIDGE_DEST="${HOME}/.local/share/gnome-shell/extensions/${BRIDGE_UUID}"

API_BASE="https://my-learning-hub-steel.vercel.app"
EXT_TOKEN=""
INSTALL_BRIDGE="yes"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --token)
      EXT_TOKEN="${2:-}"
      shift 2
      ;;
    --api-url)
      API_BASE="${2:-$API_BASE}"
      shift 2
      ;;
    --no-gnome-bridge)
      INSTALL_BRIDGE="no"
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

chmod +x "${AGENT_SRC}"
mkdir -p "${CONFIG_DIR}" "${SYSTEMD_DIR}"
chmod 700 "${CONFIG_DIR}"

if [[ -z "${EXT_TOKEN}" && -f "${CONFIG_FILE}" ]]; then
  echo "Existing config found at ${CONFIG_FILE}."
elif [[ -z "${EXT_TOKEN}" ]]; then
  read -r -s -p "Paste your mlh_ext_... Sync Token from /monitor: " EXT_TOKEN
  echo ""
fi

if [[ -n "${EXT_TOKEN}" ]]; then
  if [[ "${EXT_TOKEN}" != mlh_ext_* ]]; then
    echo "Error: Sync token must start with mlh_ext_" >&2
    exit 1
  fi
  python3 - "$CONFIG_FILE" "$API_BASE" "$EXT_TOKEN" <<'PY'
import json, os, sys
path, api_base, token = sys.argv[1], sys.argv[2], sys.argv[3]
with open(path, "w", encoding="utf-8") as f:
    json.dump({"apiBaseUrl": api_base.rstrip("/"), "extToken": token}, f, indent=2)
os.chmod(path, 0o600)
PY
  echo "Saved secure config to ${CONFIG_FILE} (chmod 600)."
fi

if [[ "${XDG_SESSION_TYPE:-}" == "wayland" && "${INSTALL_BRIDGE}" == "yes" ]]; then
  mkdir -p "${BRIDGE_DEST}"
  cp -f "${BRIDGE_SRC}/metadata.json" "${BRIDGE_SRC}/extension.js" "${BRIDGE_DEST}/"
  echo "Installed optional GNOME focus bridge to ${BRIDGE_DEST}."
  if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions enable "${BRIDGE_UUID}" 2>/dev/null || \
      echo "Note: Log out & back in once on Wayland, then run: gnome-extensions enable ${BRIDGE_UUID}"
  fi
fi

cat > "${SERVICE_FILE}" <<EOF
[Unit]
Description=My Learning Hub Desktop Companion Monitor
After=graphical-session.target network-online.target
PartOf=graphical-session.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 "${AGENT_SRC}"
Restart=on-failure
RestartSec=5
Nice=19
IOSchedulingClass=idle
Environment=PYTHONUNBUFFERED=1

[Install]
WantedBy=graphical-session.target default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now mlh-desktop-monitor.service

echo ""
echo "Installed & started mlh-desktop-monitor.service (Nice=19, auto-start on login)."
echo "Check status:  systemctl --user status mlh-desktop-monitor.service"
echo "View logs:     journalctl --user -u mlh-desktop-monitor.service -f"
