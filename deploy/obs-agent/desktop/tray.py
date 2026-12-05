"""A small read-only KDE StatusNotifierItem using the existing session D-Bus."""
from functools import lru_cache
from pathlib import Path

import gi
gi.require_version("GdkPixbuf", "2.0")
from gi.repository import GdkPixbuf, Gio, GLib

ASSET = Path(__file__).with_name("kontrakurs-k.svg")
SIZES = (16, 22, 32, 48)


@lru_cache(maxsize=2)
def logo_pixmaps(connected):
    base = ASSET.read_bytes()
    # The brand mark stays recognizable; only the small status dot changes.
    svg = base.replace(b"#ff3b45", b"#65db9a") if connected else base
    result = []
    for size in SIZES:
        loader = GdkPixbuf.PixbufLoader.new_with_type("svg")
        loader.set_size(size, size)
        loader.write(svg)
        loader.close()
        pix = loader.get_pixbuf()
        width, height, stride = pix.get_width(), pix.get_height(), pix.get_rowstride()
        rgba = pix.get_pixels()
        assert pix.get_n_channels() == 4 and pix.get_has_alpha()
        argb = bytearray()
        for y in range(height):
            for x in range(width):
                i = y * stride + x * 4
                r, g, b, a = rgba[i:i + 4]
                argb.extend((a, r, g, b))
        result.append((width, height, bytes(argb)))
    return result

PATH = "/StatusNotifierItem"
WATCHER = "org.kde.StatusNotifierWatcher"
INTERFACE = "org.kde.StatusNotifierItem"
XML = f"""<node>
 <interface name="{INTERFACE}">
  <method name="Activate"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="SecondaryActivate"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="ContextMenu"><arg type="i" direction="in"/><arg type="i" direction="in"/></method>
  <method name="Scroll"><arg type="i" direction="in"/><arg type="s" direction="in"/></method>
  <property name="Category" type="s" access="read"/>
  <property name="Id" type="s" access="read"/>
  <property name="Title" type="s" access="read"/>
  <property name="Status" type="s" access="read"/>
  <property name="WindowId" type="i" access="read"/>
  <property name="IconName" type="s" access="read"/>
  <property name="IconPixmap" type="a(iiay)" access="read"/>
  <property name="OverlayIconName" type="s" access="read"/>
  <property name="OverlayIconPixmap" type="a(iiay)" access="read"/>
  <property name="AttentionIconName" type="s" access="read"/>
  <property name="AttentionIconPixmap" type="a(iiay)" access="read"/>
  <property name="AttentionMovieName" type="s" access="read"/>
  <property name="ToolTip" type="(sa(iiay)ss)" access="read"/>
  <property name="IconThemePath" type="s" access="read"/>
  <property name="ItemIsMenu" type="b" access="read"/>
  <property name="Menu" type="o" access="read"/>
  <signal name="NewIcon"/>
  <signal name="NewToolTip"/>
 </interface>
</node>"""


class StatusTray:
    def __init__(self, connection, activate, watch_changed):
        self.connection = connection
        self.activate = activate
        self.watch_changed = watch_changed
        self.connected = False
        self.summary = "Verbindung wird geprüft …"
        self.registered = False
        self.epoch = 0
        self.interface = Gio.DBusNodeInfo.new_for_xml(XML)
        self.object_id = connection.register_object(
            PATH, self.interface.interfaces[0], self.method, self.get_property, None,
        )
        self.watch_id = Gio.bus_watch_name_on_connection(
            connection, WATCHER, Gio.BusNameWatcherFlags.NONE, self.appeared, self.vanished,
        )

    def appeared(self, connection, _name, _owner):
        self.epoch += 1
        epoch = self.epoch
        def finish(conn, result):
            try:
                conn.call_finish(result)
                registered = True
            except GLib.Error:
                registered = False
            if epoch == self.epoch:
                self.registered = registered
                self.watch_changed()
        connection.call(
            WATCHER, "/StatusNotifierWatcher", WATCHER, "RegisterStatusNotifierItem",
            GLib.Variant("(s)", (PATH,)), GLib.VariantType.new("()"),
            Gio.DBusCallFlags.NONE, 3000, None, finish,
        )

    def vanished(self, _connection, _name):
        self.epoch += 1
        self.registered = False
        self.watch_changed()

    def get_property(self, _connection, _sender, _path, _interface, name):
        return self.properties()[name]

    def properties(self):
        title = "Videomaker OBS"
        strings = {"Category": "ApplicationStatus", "Id": "videomaker-obs", "Title": title,
                   "Status": "Active", "IconName": "", "IconThemePath": "",
                   "OverlayIconName": "", "AttentionIconName": "", "AttentionMovieName": ""}
        values = {key: GLib.Variant("s", value) for key, value in strings.items()}
        for name in ("OverlayIconPixmap", "AttentionIconPixmap"):
            values[name] = GLib.Variant("a(iiay)", [])
        pixels = logo_pixmaps(self.connected)
        values.update({
            "IconPixmap": GLib.Variant("a(iiay)", pixels),
            "WindowId": GLib.Variant("i", 0), "ItemIsMenu": GLib.Variant("b", False),
            "Menu": GLib.Variant("o", "/NO_DBUSMENU"),
            "ToolTip": GLib.Variant("(sa(iiay)ss)", ("", pixels, title, self.summary)),
        })
        return values

    def method(self, _connection, _sender, _path, _interface, method, _args, invocation):
        if method in {"Activate", "SecondaryActivate", "ContextMenu"}:
            self.activate()
        invocation.return_value(GLib.Variant("()", ()))

    def update(self, connected, summary):
        if connected == self.connected and summary == self.summary:
            return
        self.connected, self.summary = connected, summary
        values = self.properties()
        self.connection.emit_signal(None, PATH, INTERFACE, "NewIcon", None)
        self.connection.emit_signal(None, PATH, INTERFACE, "NewToolTip", None)
        self.connection.emit_signal(
            None, PATH, "org.freedesktop.DBus.Properties", "PropertiesChanged",
            GLib.Variant("(sa{sv}as)", (INTERFACE, {k: values[k] for k in ("IconPixmap", "ToolTip")}, [])),
        )

    def close(self):
        self.epoch += 1
        Gio.bus_unwatch_name(self.watch_id)
        self.connection.unregister_object(self.object_id)
