"""A small read-only KDE StatusNotifierItem using the existing session D-Bus."""
from gi.repository import Gio, GLib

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
        self.icon = "network-offline"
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
                   "Status": "Active", "IconName": self.icon, "IconThemePath": "",
                   "OverlayIconName": "", "AttentionIconName": "", "AttentionMovieName": ""}
        values = {key: GLib.Variant("s", value) for key, value in strings.items()}
        for name in ("IconPixmap", "OverlayIconPixmap", "AttentionIconPixmap"):
            values[name] = GLib.Variant("a(iiay)", [])
        values.update({
            "WindowId": GLib.Variant("i", 0), "ItemIsMenu": GLib.Variant("b", False),
            "Menu": GLib.Variant("o", "/NO_DBUSMENU"),
            "ToolTip": GLib.Variant("(sa(iiay)ss)", (self.icon, [], title, self.summary)),
        })
        return values

    def method(self, _connection, _sender, _path, _interface, method, _args, invocation):
        if method in {"Activate", "SecondaryActivate", "ContextMenu"}:
            self.activate()
        invocation.return_value(GLib.Variant("()", ()))

    def update(self, connected, summary):
        icon = "network-transmit-receive" if connected else "network-offline"
        if icon == self.icon and summary == self.summary:
            return
        self.icon, self.summary = icon, summary
        values = self.properties()
        self.connection.emit_signal(None, PATH, INTERFACE, "NewIcon", None)
        self.connection.emit_signal(None, PATH, INTERFACE, "NewToolTip", None)
        self.connection.emit_signal(
            None, PATH, "org.freedesktop.DBus.Properties", "PropertiesChanged",
            GLib.Variant("(sa{sv}as)", (INTERFACE, {k: values[k] for k in ("IconName", "ToolTip")}, [])),
        )

    def close(self):
        self.epoch += 1
        Gio.bus_unwatch_name(self.watch_id)
        self.connection.unregister_object(self.object_id)
