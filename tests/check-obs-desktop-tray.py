"""A fake KDE watcher exercises real Gio D-Bus without a display or OBS."""
import json
import os
import sys
import tempfile
import time
from pathlib import Path

from gi.repository import Gio, GLib

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy/obs-agent/desktop"))
from tray import StatusTray, PATH, WATCHER, INTERFACE
from window import agent_link


def connection():
    return Gio.DBusConnection.new_for_address_sync(
        os.environ["DBUS_SESSION_BUS_ADDRESS"],
        Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION,
        None, None,
    )


def until(condition):
    context = GLib.MainContext.default()
    stop = time.monotonic() + 4
    while time.monotonic() < stop:
        while context.pending():
            context.iteration(False)
        if condition():
            return
        time.sleep(0.01)
    raise AssertionError("D-Bus did not deliver the expected change")


def call(conn, *args):
    response = []
    def finish(source, result):
        try:
            response.append(source.call_finish(result))
        except GLib.Error as exc:
            response.append(exc)
    conn.call(*args, Gio.DBusCallFlags.NONE, 2000, None, finish)
    until(lambda: response)
    if isinstance(response[0], GLib.Error):
        raise response[0]
    return response[0]


def check_tray():
    watcher, app = connection(), connection()
    interface = Gio.DBusNodeInfo.new_for_xml(f"""<node><interface name="{WATCHER}">
      <method name="RegisterStatusNotifierItem"><arg type="s" direction="in"/></method>
    </interface></node>""")
    registrations = []
    def register(_conn, sender, _path, _interface, _method, args, invocation):
        registrations.append((sender, args.unpack()))
        invocation.return_value(GLib.Variant("()", ()))
    watcher.register_object("/StatusNotifierWatcher", interface.interfaces[0], register, None, None)
    owned = Gio.bus_own_name_on_connection(watcher, WATCHER, Gio.BusNameOwnerFlags.NONE, None, None)
    clicks = []
    tray = StatusTray(app, lambda: clicks.append(True), lambda: None)
    try:
        until(lambda: tray.registered)
        assert registrations == [(app.get_unique_name(), (PATH,))]
        tray.update(True, "OBS lokal verbunden und Videomaker online")
        def prop(key):
            return call(watcher, app.get_unique_name(), PATH, "org.freedesktop.DBus.Properties", "Get",
                        GLib.Variant("(ss)", (INTERFACE, key)), GLib.VariantType.new("(v)")).unpack()[0]
        assert prop("IconName") == ""
        live = prop("IconPixmap")
        assert [(w, h) for w, h, _ in live] == [(16, 16), (22, 22), (32, 32), (48, 48)]
        assert all(len(blob) == w * h * 4 for w, h, blob in live)
        assert any(bytes((255, 0x65, 0xdb, 0x9a)) in bytes(blob) for _, _, blob in live)
        assert "Videomaker online" in prop("ToolTip")[3]
        tray.update(False, "Verbindung getrennt")
        offline = prop("IconPixmap")
        assert offline != live
        assert any(bytes((255, 0xff, 0x3b, 0x45)) in bytes(blob) for _, _, blob in offline)
        call(watcher, app.get_unique_name(), PATH, INTERFACE, "Activate",
             GLib.Variant("(ii)", (0, 0)), GLib.VariantType.new("()"))
        assert clicks == [True]
    finally:
        tray.close()
        Gio.bus_unown_name(owned)
        watcher.close_sync(None)
        app.close_sync(None)


def check_status_file():
    with tempfile.TemporaryDirectory() as home:
        root = Path(home)
        status = root / "videomaker-obs-status.json"
        assert agent_link(root, 30_000) is None
        status.write_text(json.dumps({"updatedAt": 20_000, "serverReachable": True}))
        status.chmod(0o600)
        assert agent_link(root, 30_000) is True
        assert agent_link(root, 32_001) is None
        assert agent_link(root, 19_999) is None
        status.write_text(json.dumps({"updatedAt": 30_000, "serverReachable": False}))
        assert agent_link(root, 30_000) is False
        status.chmod(0o644)
        assert agent_link(root, 30_000) is None


if __name__ == "__main__":
    check_status_file()
    check_tray()
    print("Private freshness checks and real D-Bus tray registration, tooltip and activation passed.")
