#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
node=''
desktop=0
autostart=0
while (($#)); do
 case "$1" in
  --node) (($# >= 2)) || exit 2; node=$2; shift 2;;
  --desktop) desktop=1; shift;;
  --autostart) autostart=1; shift;;
  *) echo 'Verwendung: install.sh [--node /absoluter/pfad/zu/node] [--desktop] [--autostart]' >&2; exit 2;;
 esac
done
[[ -n "$node" ]] || node=$(command -v node || true)
[[ "$node" = /* && -x "$node" ]] || { echo 'Node.js 22 oder neuer nicht gefunden.' >&2; exit 1; }
"$node" -e 'if (+process.versions.node.split(".")[0] < 22 || typeof WebSocket !== "function" || !process.loadEnvFile) process.exit(1)'
/usr/bin/python3 -c 'import gi; gi.require_version("Gtk", "3.0"); from gi.repository import Gtk' ||
 { echo 'GTK 3/PyGObject fehlen (Ubuntu: python3-gi gir1.2-gtk-3.0).' >&2; exit 1; }
local_data="$HOME/.local/share"
agent="$local_data/videomaker-obs"
app="$agent/desktop"
[[ -f "$agent/agent.mjs" ]] || { echo 'Bitte zuerst den Videomaker-OBS-Agenten installieren.' >&2; exit 1; }
install -d -m 700 "$app"
install -m 600 "$here/bridge.mjs" "$app/bridge.mjs"
install -m 600 "$here/tray.py" "$app/tray.py"
install -m 600 "$here/kontrakurs-k.svg" "$app/kontrakurs-k.svg"
install -m 700 "$here/window.py" "$app/window.py"
printf '%s\n' "$node" > "$app/node-path"
install -d "$local_data/applications"
desktop_dir=''
if ((desktop)); then
 desktop_dir=$(xdg-user-dir DESKTOP 2>/dev/null || true)
 [[ "$desktop_dir" = /* && "$desktop_dir" != "$HOME" && -d "$desktop_dir" ]] ||
  { echo 'Desktop-Ordner nicht eindeutig; Anwendung bleibt im Menü verfügbar.' >&2; desktop_dir=''; }
fi
autostart_dir=''
if ((autostart)); then
 autostart_dir="${XDG_CONFIG_HOME:-$HOME/.config}/autostart"
 install -d "$autostart_dir"
fi
/usr/bin/python3 - "$app/window.py" "$local_data/applications" "$desktop_dir" "$autostart_dir" <<'PY'
import os
import sys
import tempfile
from pathlib import Path

exec_path, applications, desktop, autostart = sys.argv[1:]
if any(ord(c) < 32 or ord(c) == 127 for c in exec_path):
    raise SystemExit("Installationspfad enthält Steuerzeichen.")
# Desktop entry string escaping first, then the quoted Exec argument escaping.
special = {"\\", chr(96), '"', "$"}
argument = "".join("\\" + c if c in special else ("%%" if c == "%" else c) for c in exec_path)
argument = argument.replace("\\", "\\\\")
icon = str(Path(exec_path).with_name("kontrakurs-k.svg")).replace("\\", "\\\\")
content = "[Desktop Entry]\nType=Application\nName=Videomaker OBS\nComment=Verbindung zwischen lokalem OBS Studio und Videomaker anzeigen\nIcon=" + icon + "\nExec=\"" + argument + "\"\nTerminal=false\nCategories=AudioVideo;Video;\n"
filename = "de.videomaker.ObsDesktop.desktop"
entries = [(applications, 0o644, False)]
if desktop:
    entries.append((desktop, 0o755, False))
if autostart:
    entries.append((autostart, 0o644, True))
for root, mode, start_in_tray in entries:
    where = Path(root) / filename
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=root, delete=False) as temp:
        temp.write(content.replace('Exec="' + argument + '"\n', 'Exec="' + argument + '" --tray\n')
                   if start_in_tray else content)
        os.chmod(temp.name, mode)
    os.replace(temp.name, where)
print("Installiert: Videomaker OBS im Anwendungsmenü" + (" und auf dem Desktop." if desktop else "."))
PY
