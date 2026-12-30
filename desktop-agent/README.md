# My Learning Hub — Ubuntu Desktop Companion Agent

Ultra-lightweight **pure Python 3 stdlib** companion daemon (~10–20 MB RAM, `Nice=19`, zero `pip install`) that tracks native desktop apps (AntiGravity IDE, VS Code, Cursor, IntelliJ, Terminal, PDF viewers, Obsidian, LibreOffice, etc.) and keeps honest **Online / Away / Offline** presence synced with your `/u/:handle` Monitor profile.

## Quick Install (Ubuntu 24.04 / 26.04)

Uses the **exact same `mlh_ext_...` sync token** as the Browser Extension:

```bash
cd "desktop-agent" && chmod +x install.sh uninstall.sh mlh_desktop_agent.py
./install.sh --token mlh_ext_YOUR_TOKEN_HERE
```

*(Or run `./install.sh` without flags for a hidden interactive prompt.)*

## X11 vs. Wayland (GNOME Shell 45–50)

- **X11 (`Ubuntu on Xorg`):** Reads focused window class + title directly with `xprop`. Zero extensions needed.
- **Wayland (`GNOME Shell 46–50`, default on Ubuntu 24.04/26.04):**
  - `install.sh` automatically copies the tiny, reviewable local session-bus bridge (`gnome-window-bridge/` → `~/.local/share/gnome-shell/extensions/mlh-focus-bridge@mylearninghub.local`) and enables it.
  - GNOME Shell loads newly added extensions on your next login — **log out & back in once**, then confirm:
    ```bash
    gnome-extensions enable mlh-focus-bridge@mylearninghub.local
    ```
  - Until that bridge is active, the agent still runs safely with zero crashes and reports **Online / Away** presence cleanly using GNOME's native `org.gnome.Mutter.IdleMonitor`.

## Privacy & Zero Double-Counting

- **Zero screenshots, zero keystrokes, zero passwords, zero chat contents.**
- Skips password managers (`Bitwarden`, `KeePass`, `1Password`, `Seahorse`), `polkit`/sudo prompts, lock screens, and incognito/private windows.
- When `Brave`, `Chrome`, `Chromium`, `Firefox`, or `Edge` is focused, the agent sends ONLY a lightweight `keep_alive` ping so the **Browser Extension** owns richer tab/URL/YouTube/IITM tracking with zero duplicate study hours.
- Discards fake time jumps on laptop suspend/wake and sends `offline` on clean shutdown/logout.

## Commands

```bash
systemctl --user status mlh-desktop-monitor.service
journalctl --user -u mlh-desktop-monitor.service -f
./uninstall.sh          # stop & remove systemd unit
./uninstall.sh --purge  # also delete ~/.config/mlh-monitor & GNOME bridge
```
