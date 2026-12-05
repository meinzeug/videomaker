#!/usr/bin/python3
"""Read-only local Videomaker OBS connection status."""
import json
import os
import stat
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import time
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent


def agent_link(runtime=None, now_ms=None):
    if runtime is None:
        runtime = Path(os.environ.get("XDG_RUNTIME_DIR") or "/run/user/" + str(os.getuid()))
    if now_ms is None:
        now_ms = int(time() * 1000)
    try:
        fd = os.open(runtime / "videomaker-obs-status.json", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as source:
            meta = os.fstat(source.fileno())
            if not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.getuid() or meta.st_mode & 0o077:
                return None
            raw = source.read(2049)
        if len(raw) > 2048:
            return None
        status = json.loads(raw)
        if not isinstance(status, dict):
            return None
        stamp = status.get("updatedAt")
        reachable = status.get("serverReachable")
        if type(stamp) is int and 0 <= now_ms - stamp <= 12_000 and type(reachable) is bool:
            return reachable
    except (OSError, ValueError):
        pass
    return None


def read_status():
    try:
        proc = subprocess.run(
            [(HERE / "node-path").read_text().strip(), str(HERE / "bridge.mjs"), "status"],
            capture_output=True, text=True, timeout=8, check=False,
        )
        result = json.loads(proc.stdout)
        if not isinstance(result, dict):
            raise ValueError()
    except (OSError, ValueError, subprocess.TimeoutExpired):
        result = {"ok": False, "error": "Lokaler OBS-Helfer nicht verfügbar."}
    try:
        result["agent"] = subprocess.run(
            ["systemctl", "--user", "is-active", "--quiet", "videomaker-obs.service"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=2, check=False,
        ).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        result["agent"] = False
    result["serverReachable"] = agent_link() if result["agent"] else None
    return result


def launch(tray_only):
    import gi
    gi.require_version("Gtk", "3.0")
    from gi.repository import GLib, Gtk
    from tray import StatusTray

    app = Gtk.Application(application_id="de.videomaker.ObsDesktop")
    pool = ThreadPoolExecutor(max_workers=1)
    tray = None
    window = None
    busy = False
    shut_down = False
    result = {}
    refresh_timer = None
    first_activation = True

    def labels():
        service = ("Hintergrunddienst: läuft" if result.get("agent")
                   else "Hintergrunddienst: nicht aktiv")
        obs = ("OBS: lokal verbunden" if result.get("ok")
               else result.get("error", "OBS-Verbindung wird geprüft …"))
        link = result.get("serverReachable")
        server = ("Videomaker: verbunden" if link is True else "Videomaker: nicht erreichbar"
                  if link is False else "Videomaker: Verbindungsstatus unbekannt")
        return service, obs, server

    def update_window():
        if window is not None:
            service.set_text(labels()[0] if result else "Hintergrunddienst wird geprüft …")
            obs.set_text(labels()[1])
            server.set_text(labels()[2])
            tray_state.set_text("Statussymbol in der Systemleiste angemeldet." if tray and tray.registered
                                else "Kein kompatibler Eintrag in der Systemleiste bestätigt.")
            web.set_sensitive(bool(result.get("dashboard")))

    def done(data):
        nonlocal busy, result
        if shut_down:
            return False
        result, busy = data, False
        if tray:
            tray.update(bool(result.get("ok") and result.get("serverReachable") is True), " · ".join(labels()))
        update_window()
        return False

    def refresh():
        nonlocal busy
        if shut_down:
            return False
        if not busy:
            busy = True
            future = pool.submit(read_status)
            future.add_done_callback(lambda job: GLib.idle_add(done, job.result()))
        return True

    def open_dashboard(_button):
        url = result.get("dashboard")
        if url and urlsplit(url).scheme in {"https", "http"}:
            try:
                subprocess.Popen(["xdg-open", url + "/#obs"], stdout=subprocess.DEVNULL,
                                 stderr=subprocess.DEVNULL, start_new_session=True)
            except OSError:
                tray_state.set_text("Web-Dashboard konnte nicht geöffnet werden.")

    def forget_window(_window):
        nonlocal window
        window = None

    def show_window():
        nonlocal window, service, obs, server, tray_state, web
        if window is not None:
            window.present()
            return
        window = Gtk.ApplicationWindow(application=app)
        window.set_title("Videomaker OBS · Verbindung")
        window.set_default_size(420, 230)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        box.set_border_width(20)
        window.add(box)
        service, obs, server, tray_state = (Gtk.Label(xalign=0) for _ in range(4))
        for label in (service, obs, server, tray_state):
            label.set_line_wrap(True)
            box.pack_start(label, False, False, 0)
        web = Gtk.Button.new_with_mnemonic("_Web-Dashboard öffnen")
        web.connect("clicked", open_dashboard)
        close = Gtk.Button.new_with_mnemonic("_Statusanzeige beenden")
        close.connect("clicked", lambda _button: app.quit())
        buttons = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        for button in (web, close):
            buttons.pack_start(button, False, False, 0)
        box.pack_start(buttons, False, False, 0)
        window.connect("destroy", forget_window)
        update_window()
        window.show_all()

    service = obs = server = tray_state = web = None

    def startup(application):
        nonlocal tray, refresh_timer
        application.hold()
        connection = application.get_dbus_connection()
        if connection:
            try:
                tray = StatusTray(connection, show_window, update_window)
            except (GLib.Error, RuntimeError):
                tray = None
        refresh()
        refresh_timer = GLib.timeout_add_seconds(4, refresh)

    def activate(_app):
        nonlocal first_activation
        hide = first_activation and tray_only
        first_activation = False
        if not hide:
            show_window()

    def shutdown(_app):
        nonlocal shut_down
        shut_down = True
        if refresh_timer:
            GLib.source_remove(refresh_timer)
        if tray:
            tray.close()
        pool.shutdown(wait=False, cancel_futures=True)

    app.connect("startup", startup)
    app.connect("activate", activate)
    app.connect("shutdown", shutdown)
    return app.run([sys.argv[0]])


if __name__ == "__main__":
    if sys.argv[1:] == ["--status"]:
        data = read_status()
        print(json.dumps(data, ensure_ascii=False))
        sys.exit(0 if data.get("ok") else 1)
    if sys.argv[1:] not in ([], ["--tray"]):
        sys.exit("Verwendung: Videomaker-OBS-Desktop [--status | --tray]")
    sys.exit(launch(sys.argv[1:] == ["--tray"]))
