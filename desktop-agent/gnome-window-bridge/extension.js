import Gio from 'gi://Gio';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

const IFACE_XML = `
<node>
  <interface name="org.gnome.Shell.Extensions.MlhFocus">
    <method name="GetFocusedWindow">
      <arg type="s" direction="out" name="json"/>
    </method>
  </interface>
</node>`;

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
}
