#!/usr/bin/env bash
set -euo pipefail
umask 077
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
node_bin="$(readlink -f "$(command -v node)")"
if [[ ! "$node_bin" =~ ^/[a-zA-Z0-9_./+-]+$ || ! -x "$node_bin" ]]; then
  printf '%s\n' 'Node.js-Pfad wird nicht unterstützt.' >&2
  exit 1
fi
"$node_bin" --input-type=module -e 'if(typeof WebSocket!=="function"||typeof process.loadEnvFile!=="function"||Number(process.versions.node.split(".")[0])<22) throw new Error("Node.js ab Version 22 mit WebSocket erforderlich")'
install -d -m 700 "$HOME/.local/share/videomaker-obs" "$HOME/.config/videomaker-obs" "$HOME/.config/systemd/user"
install -m 600 "$here/agent.mjs" "$HOME/.local/share/videomaker-obs/agent.mjs"
for file in layout.mjs provision-layout.mjs layout-local.mjs layout-cli.mjs scene-editor.mjs scene-edit-contract.mjs status-local.mjs; do
  install -m 600 "$here/$file" "$HOME/.local/share/videomaker-obs/$file"
done
unit="$HOME/.config/systemd/user/videomaker-obs.service"
# The user systemd instance may not inherit the interactive login's nvm PATH.
sed "s|ExecStart=/usr/bin/env node |ExecStart=$node_bin |" "$here/videomaker-obs.service" > "$unit"
chmod 600 "$unit"
config="$HOME/.config/videomaker-obs/agent.env"
if [[ ! -e "$config" ]]; then install -m 600 "$here/agent.env.example" "$config"; fi
systemctl --user daemon-reload
printf 'Konfiguration: %s\nStart nach Einrichtung: systemctl --user enable --now videomaker-obs.service\n' "$config"
