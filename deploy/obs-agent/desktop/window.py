#!/usr/bin/python3
"""Native local OBS controls; Python never reads OBS credentials."""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent


def read_status(args):
    try:
        proc = subprocess.run(
            [(HERE / "node-path").read_text().strip(), str(HERE / "bridge.mjs"), *args],
            capture_output=True, text=True, timeout=12, check=False,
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
    return result


def launch():
    import gi
    gi.require_version("Gtk", "3.0")
    from gi.repository import GLib, Gtk

    app = Gtk.Application(application_id="de.videomaker.ObsDesktop")

    def activate(application):
        existing = application.get_active_window()
        if existing:
            existing.present()
            return
        pool = ThreadPoolExecutor(max_workers=1)
        window = Gtk.ApplicationWindow(application=application)
        window.set_title("Videomaker · OBS Studio")
        window.set_default_size(520, 360)
        layout = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        layout.set_border_width(20)
        window.add(layout)
        title = Gtk.Label(label="Videomaker · OBS Studio", xalign=0)
        title.get_style_context().add_class("title")
        layout.pack_start(title, False, False, 0)
        agent = Gtk.Label(label="Hintergrunddienst: wird geprüft …", xalign=0)
        obs = Gtk.Label(label="OBS: wird geprüft …", xalign=0)
        active = Gtk.Label(label="", xalign=0)
        details = Gtk.Label(label="", xalign=0)
        details.set_line_wrap(True)
        for label in (agent, obs, active, details):
            layout.pack_start(label, False, False, 0)

        scene_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        scenes = Gtk.ComboBoxText()
        scenes.set_hexpand(True)
        scene_label = Gtk.Label.new_with_mnemonic("_Szene:")
        scene_label.set_mnemonic_widget(scenes)
        scene_button = Gtk.Button.new_with_mnemonic("Szene _wechseln")
        for widget in (scene_label, scenes, scene_button):
            scene_row.pack_start(widget, widget is scenes, widget is scenes, 0)
        layout.pack_start(scene_row, False, False, 0)

        targets = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        record_button = Gtk.Button.new_with_mnemonic("_Aufnahme starten")
        refresh_button = Gtk.Button.new_with_mnemonic("A_ktualisieren")
        web_button = Gtk.Button.new_with_mnemonic("_Web-Dashboard öffnen")
        for button in (record_button, refresh_button, web_button):
            targets.pack_start(button, False, False, 0)
        layout.pack_start(targets, False, False, 0)
        hint = Gtk.Label(label="Livestream, Layouts und Overlays steuerst du im Web-Dashboard.", xalign=0)
        hint.set_line_wrap(True)
        layout.pack_start(hint, False, False, 0)
        state, dashboard, busy, closed = None, None, False, False

        def sensitivity():
            enabled = not busy and bool(state)
            scenes.set_sensitive(enabled)
            scene_button.set_sensitive(enabled and scenes.get_active_text() is not None)
            record_button.set_sensitive(enabled)
            refresh_button.set_sensitive(not busy)
            web_button.set_sensitive(bool(dashboard))

        def update(result, is_command):
            nonlocal state, dashboard, busy
            if closed:
                return False
            busy = False
            agent.set_text("Hintergrunddienst: läuft" if result.get("agent") else "Hintergrunddienst: nicht aktiv")
            state = result.get("state") if result.get("ok") else None
            dashboard = result.get("dashboard") or dashboard
            if state:
                obs.set_text("OBS: lokal verbunden")
                active.set_text("Aktive Szene: " + state["scene"])
                details.set_text(("Aufnahme läuft" if state["recording"] else "Keine Aufnahme")
                                 + (" · Livestream läuft" if state["streaming"] else " · Nicht live"))
                selected = scenes.get_active_text()
                scenes.remove_all()
                for index, name in enumerate(state["scenes"]):
                    scenes.append_text(name)
                    if name == (selected if selected in state["scenes"] else state["scene"]):
                        scenes.set_active(index)
                action = "_Aufnahme stoppen" if state["recording"] else "_Aufnahme starten"
                record_button.set_label(action)
                record_button.set_use_underline(True)
            else:
                obs.set_text(result.get("error", "OBS: nicht verbunden"))
                if not is_command:
                    active.set_text("")
                details.set_text("Befehle werden bei fehlender Bestätigung nicht wiederholt." if is_command else "")
            sensitivity()
            return False

        def run(*args):
            nonlocal busy
            if busy or closed:
                return
            busy = True
            sensitivity()
            future = pool.submit(read_status, args)
            future.add_done_callback(lambda job: GLib.idle_add(update, job.result(), args != ("status",)))

        def confirm(message, detail):
            dialog = Gtk.MessageDialog(
                transient_for=window, flags=Gtk.DialogFlags.MODAL,
                message_type=Gtk.MessageType.QUESTION, buttons=Gtk.ButtonsType.OK_CANCEL,
                text=message,
            )
            dialog.format_secondary_text(detail)
            dialog.set_default_response(Gtk.ResponseType.CANCEL)
            try:
                return dialog.run() == Gtk.ResponseType.OK
            finally:
                dialog.destroy()

        def change_scene(_button):
            picked = scenes.get_active_text()
            if state and picked and picked != state["scene"]:
                if not state["streaming"]:
                    run("scene", "--name", picked)
                elif confirm("Szene im laufenden Livestream wechseln?",
                             "Die ausgewählte Szene wird sofort sichtbar: " + picked):
                    run("scene", "--name", picked, "--live-confirmed")

        def change_recording(_button):
            if not state:
                return
            on = state["recording"]
            if confirm("Aufnahme auf diesem Rechner stoppen?" if on else "Aufnahme auf diesem Rechner starten?",
                       "Es wird kein Livestream ausgelöst."):
                run("record", "stop" if on else "start")

        def open_dashboard(_button):
            if dashboard and urlsplit(dashboard).scheme in {"https", "http"}:
                try:
                    subprocess.Popen(["xdg-open", dashboard], stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, start_new_session=True)
                except OSError:
                    details.set_text("Web-Dashboard konnte nicht geöffnet werden.")

        def tick():
            if closed:
                return False
            run("status")
            return True

        def shutdown(_window):
            nonlocal closed
            closed = True
            pool.shutdown(wait=False, cancel_futures=True)

        window.connect("destroy", shutdown)
        scenes.connect("changed", lambda _box: sensitivity())
        scene_button.connect("clicked", change_scene)
        record_button.connect("clicked", change_recording)
        refresh_button.connect("clicked", lambda _button: run("status"))
        web_button.connect("clicked", open_dashboard)
        sensitivity()
        window.show_all()
        tick()
        GLib.timeout_add_seconds(3, tick)

    app.connect("activate", activate)
    return app.run([sys.argv[0]])


if __name__ == "__main__":
    if sys.argv[1:] == ["--status"]:
        data = read_status(("status",))
        print(json.dumps(data, ensure_ascii=False))
        sys.exit(0 if data.get("ok") else 1)
    if len(sys.argv) != 1:
        sys.exit("Verwendung: Videomaker-OBS-Desktop [--status]")
    sys.exit(launch())
