import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

const IFACE_XML = `
<node>
  <interface name="org.gnome.Shell.Extensions.MlhFocus">
    <method name="GetFocusedWindow">
      <arg type="s" direction="out" name="json"/>
    </method>
    <method name="GetVisibleLayout">
      <arg type="s" direction="out" name="json"/>
    </method>
  </interface>
</node>`;

const PRIVACY_SKIP_RE =
  /(bitwarden|keepass|1password|lastpass|dashlane|seahorse|gnome-keyring|polkit|pinentry|gcr-prompter|screensaver|lock\s*screen|incognito|inprivate|private\s*browsing)/i;

function detectBrowserKey(wmClass) {
  const s = String(wmClass || '').toLowerCase();
  if (s.includes('brave')) return 'brave';
  if (s.includes('edg') || s.includes('microsoft-edge')) return 'edge';
  if (s.includes('chromium')) return 'chromium';
  if (s.includes('chrome')) return 'chrome';
  if (s.includes('librewolf')) return 'librewolf';
  if (s.includes('firefox')) return 'firefox';
  if (s.includes('vivaldi')) return 'vivaldi';
  if (s.includes('opera')) return 'opera';
  if (s.includes('thorium')) return 'thorium';
  if (/\bzen\b/.test(s)) return 'zen';
  return null;
}

// Compute fraction of rect `target` NOT covered by higher-z-order rectangles (sampled lightweight 5x5 grid)
function computeVisibleFraction(target, occluders) {
  if (target.width <= 0 || target.height <= 0) return 0;
  if (occluders.length === 0) return 1;
  let visibleSamples = 0;
  const steps = 5;
  const total = steps * steps;
  for (let gx = 0; gx < steps; gx++) {
    const px = target.x + ((gx + 0.5) * target.width) / steps;
    for (let gy = 0; gy < steps; gy++) {
      const py = target.y + ((gy + 0.5) * target.height) / steps;
      let covered = false;
      for (const occ of occluders) {
        if (px >= occ.x && px <= occ.x + occ.width && py >= occ.y && py <= occ.y + occ.height) {
          covered = true;
          break;
        }
      }
      if (!covered) visibleSamples++;
    }
  }
  return visibleSamples / total;
}

export default class MlhFocusBridgeExtension extends Extension {
  enable() {
    this._dbus = Gio.DBusExportedObject.wrapJSObject(IFACE_XML, this);
    this._dbus.export(Gio.DBus.session, '/org/gnome/Shell/Extensions/MlhFocus');
    this._ownerId = Gio.bus_own_name_on_connection(
      Gio.DBus.session,
      'org.gnome.Shell.Extensions.MlhFocus',
      Gio.BusNameOwnerFlags.REPLACE,
      null,
      null
    );
  }

  disable() {
    if (this._ownerId) {
      Gio.bus_unown_name(this._ownerId);
      this._ownerId = null;
    }
    if (this._dbus) {
      this._dbus.unexport();
      this._dbus = null;
    }
  }

  GetFocusedWindow() {
    try {
      const win = global.display.focus_window;
      if (!win) {
        return JSON.stringify({ wm_class: '', title: '' });
      }
      const wmClass = String(win.get_wm_class() || '').slice(0, 120);
      const title = String(win.get_title() || '').slice(0, 200);
      return JSON.stringify({ wm_class: wmClass, title });
    } catch {
      return JSON.stringify({ wm_class: '', title: '' });
    }
  }

  GetVisibleLayout() {
    try {
      const wsMgr = global.workspace_manager;
      const activeWs = wsMgr.get_active_workspace();
      const focusWin = global.display.focus_window;
      const actors = global.get_window_actors(); // ordered bottom -> top in z-order

      const higherOccluders = [];
      const visibleWindows = [];
      let focused = null;

      for (let i = actors.length - 1; i >= 0; i--) {
        const actor = actors[i];
        const metaWin = actor.get_meta_window?.();
        if (!metaWin) continue;
        if (metaWin.minimized) continue;
        if (metaWin.get_window_type() !== Meta.WindowType.NORMAL) continue;
        if (!metaWin.located_on_workspace?.(activeWs)) continue;

        const rectObj = metaWin.get_frame_rect();
        const rect = {
          x: Math.round(rectObj.x),
          y: Math.round(rectObj.y),
          width: Math.round(rectObj.width),
          height: Math.round(rectObj.height),
        };
        if (rect.width < 120 || rect.height < 120) continue;

        const wmClass = String(metaWin.get_wm_class() || '').slice(0, 80);
        const rawTitle = String(metaWin.get_title() || '').slice(0, 200);
        if (!wmClass) continue;

        // Occlusion check before privacy filter so a private window still accurately occludes windows beneath it
        const visibleFrac = computeVisibleFraction(rect, higherOccluders);
        higherOccluders.push(rect);

        if (visibleFrac < 0.15) continue;
        if (PRIVACY_SKIP_RE.test(`${wmClass} ${rawTitle}`)) continue;

        const isFocused = Boolean(focusWin && metaWin === focusWin);
        const maximized = Boolean(
          metaWin.maximized_horizontally && metaWin.maximized_vertically
        );
        const fullscreen = Boolean(metaWin.is_fullscreen?.());
        const browserKey = detectBrowserKey(wmClass);

        const entry = {
          wmClass,
          title: browserKey ? null : rawTitle, // Never leak browser titles from GNOME bridge
          rect,
          maximized,
          fullscreen,
          focused: isFocused,
          browserKey,
        };
        visibleWindows.push(entry);
        if (isFocused) {
          focused = { wm_class: wmClass, title: rawTitle, rect, maximized, fullscreen, browserKey };
        }
      }

      if (!focused && focusWin) {
        const wmClass = String(focusWin.get_wm_class() || '').slice(0, 80);
        const rawTitle = String(focusWin.get_title() || '').slice(0, 200);
        if (wmClass && !PRIVACY_SKIP_RE.test(`${wmClass} ${rawTitle}`)) {
          const r = focusWin.get_frame_rect();
          focused = {
            wm_class: wmClass,
            title: rawTitle,
            rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
            maximized: Boolean(focusWin.maximized_horizontally && focusWin.maximized_vertically),
            fullscreen: Boolean(focusWin.is_fullscreen?.()),
            browserKey: detectBrowserKey(wmClass),
          };
        }
      }

      return JSON.stringify({ focused, visibleWindows: visibleWindows.slice(0, 8) });
    } catch {
      return JSON.stringify({ focused: null, visibleWindows: [] });
    }
  }
}
