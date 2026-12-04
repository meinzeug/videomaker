#!/usr/bin/env bash
set -euo pipefail
umask 077
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
node --input-type=module -e 'if(typeof WebSocket!=="function"||typeof process.loadEnvFile!=="function"||Number(process.versions.node.split(".")[0])<22) throw new Error("Node.js ab Version 22 mit WebSocket erforderlich")'
install -d -m 700 "$HOME/.local/share/videomaker-obs" "$HOME/.config/videomaker-obs" "$HOME/.config/systemd/user"
install -m 600 "$here/agent.mjs" "$HOME/.local/share/videomaker-obs/agent.mjs"
install -m 600 "$here/videomaker-obs.service" "$HOME/.config/systemd/user/videomaker-obs.service"
config="$HOME/.config/videomaker-obs/agent.env"
if [[ ! -e "$config" ]]; then install -m 600 "$here/agent.env.example" "$config"; fi
systemctl --user daemon-reload
printf 'Konfiguration: %s\nStart nach Einrichtung: systemctl --user enable --now videomaker-obs.service\n' "$config"
