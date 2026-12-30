#!/usr/bin/env python3
"""My Learning Hub — Ultra-Lightweight Ubuntu Desktop Companion Agent.

Pure Python 3 stdlib (zero pip dependencies, ~10-20 MB RAM, Nice=19 CPU).
Tracks native apps (AntiGravity IDE, VS Code, IntelliJ, Terminal, PDF viewers,
Obsidian, etc.) and keeps honest Online / Away / Offline presence synced to
/api/monitor?action=desktop-heartbeat using the existing mlh_ext_... token.

Privacy guarantees:
- Zero screenshots, zero keystrokes, zero passwords, zero chat contents.
- Skips password managers, polkit/sudo dialogs, lock screens, and incognito windows.
- Defers to the Browser Extension when any browser window is focused (zero double-counting).
"""

from __future__ import annotations

import datetime as _dt
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

CONFIG_PATH = Path.home() / ".config" / "mlh-monitor" / "config.json"
DEFAULT_API_BASE = "https://my-learning-hub-steel.vercel.app"

POLL_INTERVAL_SEC = 2.0
SWITCH_DEBOUNCE_SEC = 0.8
STEADY_FLUSH_SEC = 25.0
KEEPALIVE_FLUSH_SEC = 25.0
IDLE_AWAY_THRESHOLD_MS = 180_000  # 3 minutes -> 'away' (still Online!)
SUSPEND_DRIFT_THRESHOLD_SEC = 15.0

PRIVACY_SKIP_RE = re.compile(
    r"(bitwarden|keepass|1password|lastpass|dashlane|seahorse|gnome-keyring|"
    r"polkit|pinentry|gcr-prompter|screensaver|lock\s*screen|authenticate|"
    r"incognito|inprivate|private\s*browsing)",
    re.IGNORECASE,
)

BROWSER_RE = re.compile(
    r"(brave|google-chrome|chromium|firefox|librewolf|\bzen\b|vivaldi|"
    r"microsoft-edge|opera|thorium)",
    re.IGNORECASE,
)

_stop_requested = False


def _handle_signal(_signum: int, _frame: Any) -> None:
    global _stop_requested
    _stop_requested = True


def load_config() -> Tuple[str, str]:
    api_base = os.environ.get("MLH_API_BASE_URL", DEFAULT_API_BASE).strip()
    token = os.environ.get("MLH_EXT_TOKEN", "").strip()
    if CONFIG_PATH.is_file():
        try:
            raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                api_base = str(raw.get("apiBaseUrl") or api_base).strip()
                token = str(raw.get("extToken") or token).strip()
        except Exception as exc:
            print(f"[mlh-desktop] Failed reading {CONFIG_PATH}: {exc}", file=sys.stderr, flush=True)
    api_base = api_base.rstrip("/")
    if not api_base.startswith(("https://", "http://")):
        api_base = DEFAULT_API_BASE
    return api_base, token


def get_local_date_and_tz() -> Tuple[str, int]:
    now = _dt.datetime.now().astimezone()
    date_key = now.strftime("%Y-%m-%d")
    offset = now.utcoffset() or _dt.timedelta(0)
    # Match JS Date.prototype.getTimezoneOffset() (minutes behind UTC; IST = -330)
    tz_offset = int(-offset.total_seconds() // 60)
    return date_key, tz_offset


def _run_cmd(cmd: list[str], timeout: float = 1.5) -> Optional[str]:
    try:
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL, timeout=timeout, text=True)
        return out.strip()
    except Exception:
        return None


def _read_x11_focused() -> Optional[Tuple[str, str]]:
    root = _run_cmd(["xprop", "-root", "_NET_ACTIVE_WINDOW"])
    if not root:
        return None
    m = re.search(r"0x[0-9a-fA-F]+", root)
    if not m or m.group(0) in ("0x0", "0x00"):
        return None
    wid = m.group(0)
    info = _run_cmd(["xprop", "-id", wid, "WM_CLASS", "_NET_WM_NAME", "WM_NAME"])
    if not info:
        return None
    wm_class = ""
    title = ""
    cls_m = re.search(r'WM_CLASS\(STRING\)\s*=\s*"([^"]*)"(?:\s*,\s*"([^"]*)")?', info)
    if cls_m:
        wm_class = cls_m.group(2) or cls_m.group(1) or ""
    t_m = re.search(r'_NET_WM_NAME\([^)]*\)\s*=\s*"(.*)"', info)
    if not t_m:
        t_m = re.search(r'WM_NAME\([^)]*\)\s*=\s*"(.*)"', info)
    if t_m:
        title = t_m.group(1)
    return wm_class.strip(), title.strip()


def _parse_gdbus_json_tuple(raw: Optional[str]) -> Optional[Dict[str, Any]]:
    if not raw:
        return None
    m = re.search(r"\('(.*)',\)", raw, re.DOTALL)
    if not m:
        return None
    payload = m.group(1).replace("\\'", "'").replace("\\\\", "\\")
    try:
        data = json.loads(payload)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _read_wayland_focused() -> Tuple[Optional[Tuple[str, str]], str]:
    # 1) Preferred: tiny local session-bus bridge from desktop-agent/gnome-window-bridge
    raw = _run_cmd(
        [
            "gdbus",
            "call",
            "--session",
            "--dest",
            "org.gnome.Shell.Extensions.MlhFocus",
            "--object-path",
            "/org/gnome/Shell/Extensions/MlhFocus",
            "--method",
            "org.gnome.Shell.Extensions.MlhFocus.GetFocusedWindow",
        ],
        timeout=1.2,
    )
    data = _parse_gdbus_json_tuple(raw)
    if data is not None:
        wm_class = str(data.get("wm_class") or "").strip()
        title = str(data.get("title") or "").strip()
        if wm_class or title:
            return (wm_class, title), "gnome_mlh_bridge"
        return None, "gnome_mlh_bridge"

    # 2) Optional fallback: popular window-calls GNOME extension if already installed
    win_list_raw = _run_cmd(
        [
            "gdbus",
            "call",
            "--session",
            "--dest",
            "org.gnome.Shell",
            "--object-path",
            "/org/gnome/Shell/Extensions/Windows",
            "--method",
            "org.gnome.Shell.Extensions.Windows.List",
        ],
        timeout=1.2,
    )
    parsed = _parse_gdbus_json_tuple(win_list_raw)
    if isinstance(parsed, list):
        focused = next((w for w in parsed if isinstance(w, dict) and w.get("focus")), None)
        if focused:
            return (
                str(focused.get("wm_class") or "").strip(),
                str(focused.get("title") or "").strip(),
            ), "window_calls"

    return None, "wayland_no_bridge"


def get_focused_window(session_type: str) -> Tuple[Optional[Tuple[str, str]], str]:
    if session_type == "x11":
        return _read_x11_focused(), "x11"
    # Wayland: try GNOME bridge first, then XWayland fallback only if bridge missing
    win, backend = _read_wayland_focused()
    if backend != "wayland_no_bridge":
        return win, backend
    return None, backend


def get_idle_ms(session_type: str) -> int:
    # Works natively on GNOME Wayland and X11 with zero extensions!
    raw = _run_cmd(
        [
            "gdbus",
            "call",
            "--session",
            "--dest",
            "org.gnome.Mutter.IdleMonitor",
            "--object-path",
            "/org/gnome/Mutter/IdleMonitor/Core",
            "--method",
            "org.gnome.Mutter.IdleMonitor.GetIdletime",
        ],
        timeout=1.0,
    )
    if raw:
        m = re.search(r"uint64\s+(\d+)", raw)
        if m:
            return int(m.group(1))
    if session_type == "x11":
        xidle = _run_cmd(["xprintidle"], timeout=1.0)
        if xidle and xidle.isdigit():
            return int(xidle)
    return 0


def post_desktop_heartbeat(api_base: str, token: str, payload: Dict[str, Any]) -> bool:
    url = f"{api_base}/api/monitor?action=desktop-heartbeat"
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Extension-Token": token,
            "User-Agent": "MLH-Desktop-Agent/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=6.0) as resp:
            return 200 <= resp.status < 300
    except urllib.error.HTTPError as err:
        if err.code == 401:
            print("[mlh-desktop] Sync token rejected (401). Update ~/.config/mlh-monitor/config.json.", file=sys.stderr, flush=True)
        return False
    except Exception:
        return False


def main() -> int:
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    api_base, token = load_config()
    if not token or not token.startswith("mlh_ext_"):
        print(
            "[mlh-desktop] Missing or invalid mlh_ext_ token. Run desktop-agent/install.sh to configure.",
            file=sys.stderr,
            flush=True,
        )
        return 1

    session_type = (os.environ.get("XDG_SESSION_TYPE") or "x11").strip().lower()
    print(f"[mlh-desktop] Starting agent (session={session_type}, server={api_base})", flush=True)

    current_key: Optional[Tuple[str, str]] = None
    pending_key: Optional[Tuple[str, str]] = None
    pending_since_mono = 0.0
    session_started_iso = ""
    last_mono = time.monotonic()
    last_wall = time.time()
    last_flush_mono = 0.0
    warned_no_bridge = False

    def flush(event_type: str, app_class: str = "", title: str = "", secs: int = 0) -> None:
        nonlocal last_flush_mono
        date_key, tz_offset = get_local_date_and_tz()
        payload: Dict[str, Any] = {
            "eventType": event_type,
            "studyDate": date_key,
            "tzOffset": tz_offset,
        }
        if event_type == "window":
            payload.update(
                {
                    "liveStatus": "active",
                    "appClass": app_class[:120],
                    "appName": app_class[:120],
                    "windowTitle": title[:200],
                    "secondsDelta": max(0, min(1800, secs)),
                    "sessionStartedAt": session_started_iso or _dt.datetime.now(_dt.timezone.utc).isoformat(),
                }
            )
        elif event_type == "away":
            payload["liveStatus"] = "away"
        elif event_type == "keep_alive":
            payload["liveStatus"] = "online"
        elif event_type == "offline":
            payload["liveStatus"] = "offline"
        post_desktop_heartbeat(api_base, token, payload)
        last_flush_mono = time.monotonic()

    try:
        while not _stop_requested:
            now_mono = time.monotonic()
            now_wall = time.time()
            dt_mono = now_mono - last_mono
            dt_wall = now_wall - last_wall
            last_mono = now_mono
            last_wall = now_wall

            # Laptop suspend / wake guard: discard fake sleep seconds immediately!
            if abs(dt_wall - dt_mono) > SUSPEND_DRIFT_THRESHOLD_SEC or dt_mono > 60.0:
                current_key = None
                pending_key = None
                last_flush_mono = 0.0
                time.sleep(POLL_INTERVAL_SEC)
                continue

            idle_ms = get_idle_ms(session_type)
            if idle_ms >= IDLE_AWAY_THRESHOLD_MS:
                if now_mono - last_flush_mono >= KEEPALIVE_FLUSH_SEC:
                    flush("away")
                time.sleep(POLL_INTERVAL_SEC)
                continue

            win, backend = get_focused_window(session_type)
            if backend == "wayland_no_bridge":
                if not warned_no_bridge:
                    warned_no_bridge = True
                    print(
                        "[mlh-desktop] Wayland detected without GNOME focus bridge enabled. "
                        "Sending Online/Away presence keep-alives cleanly. "
                        "Enable mlh-focus-bridge@mylearninghub.local (see desktop-agent/README.md) "
                        "or log in with Ubuntu on Xorg for active-window tracking.",
                        flush=True,
                    )
                if now_mono - last_flush_mono >= KEEPALIVE_FLUSH_SEC:
                    flush("keep_alive")
                time.sleep(POLL_INTERVAL_SEC)
                continue

            if not win:
                if now_mono - last_flush_mono >= KEEPALIVE_FLUSH_SEC:
                    flush("keep_alive")
                time.sleep(POLL_INTERVAL_SEC)
                continue

            app_class, title = win
            combined = f"{app_class} {title}"

            # Privacy skip list: password managers, polkit, lock screen, incognito
            if PRIVACY_SKIP_RE.search(combined):
                current_key = None
                pending_key = None
                if now_mono - last_flush_mono >= KEEPALIVE_FLUSH_SEC:
                    flush("keep_alive")
                time.sleep(POLL_INTERVAL_SEC)
                continue

            # Browser arbitration: Browser Extension owns tab/URL/YouTube/IITM tracking!
            if BROWSER_RE.search(app_class):
                if current_key is not None:
                    # Flush remaining native app seconds before handing back to browser
                    secs = int(round(max(0.0, min(60.0, now_mono - last_flush_mono))))
                    flush("window", current_key[0], current_key[1], secs)
                    current_key = None
                pending_key = None
                if now_mono - last_flush_mono >= KEEPALIVE_FLUSH_SEC:
                    flush("keep_alive")
                time.sleep(POLL_INTERVAL_SEC)
                continue

            # Native desktop app (AntiGravity IDE, VS Code, Terminal, PDF Viewer, Obsidian, etc.)
            next_key = (app_class, title)
            if next_key != current_key:
                if pending_key != next_key:
                    pending_key = next_key
                    pending_since_mono = now_mono
                elif now_mono - pending_since_mono >= SWITCH_DEBOUNCE_SEC:
                    if current_key is not None:
                        secs = int(round(max(0.0, min(60.0, now_mono - last_flush_mono))))
                        flush("window", current_key[0], current_key[1], secs)
                    current_key = next_key
                    pending_key = None
                    session_started_iso = _dt.datetime.now(_dt.timezone.utc).isoformat()
                    flush("window", current_key[0], current_key[1], 0)
            else:
                pending_key = None
                if now_mono - last_flush_mono >= STEADY_FLUSH_SEC:
                    secs = int(round(max(0.0, min(60.0, now_mono - last_flush_mono))))
                    flush("window", current_key[0], current_key[1], secs)

            time.sleep(POLL_INTERVAL_SEC)
    finally:
        print("[mlh-desktop] Shutting down cleanly...", flush=True)
        flush("offline")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
