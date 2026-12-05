#!/usr/bin/env bash
# Synthetic recording only. Ordinary OBS is never used or modified.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node_bin=$(command -v node)
for cmd in unshare ip xvfb-run obs ffmpeg ffprobe timeout; do command -v "$cmd" >/dev/null; done
if [[ "$#" -gt 1 || ( "$#" = 1 && "$1" != --web ) ]]; then printf '%s\n' 'Verwendung: check-isolated-obs-take.sh [--web]' >&2; exit 2; fi
take=$("$node_bin" -e 'console.log(require("node:crypto").randomUUID())')
mkdir -p "$tmp/config/obs-studio/basic/profiles/Fixture" "$tmp/config/obs-studio/basic/scenes" "$tmp/config/obs-studio/plugin_config/obs-websocket" "$tmp/runtime" "$tmp/home" "$tmp/takes/$take"
cat > "$tmp/config/obs-studio/user.ini" <<'EOF'
[General]
FirstRun=true
[Basic]
Profile=Fixture
ProfileDir=Fixture
SceneCollection=Fixture
SceneCollectionFile=Fixture
EOF
cp "$tmp/config/obs-studio/user.ini" "$tmp/config/obs-studio/global.ini"
cat > "$tmp/config/obs-studio/basic/profiles/Fixture/basic.ini" <<EOF
[General]
Name=Fixture
[Output]
Mode=Simple
[SimpleOutput]
FilePath=$tmp/takes/$take
RecQuality=Small
RecFormat2=hybrid_mp4
RecEncoder=x264
[Video]
BaseCX=360
BaseCY=640
OutputCX=360
OutputCY=640
FPSType=0
FPSCommon=30
EOF
cat > "$tmp/config/obs-studio/basic/scenes/Fixture.json" <<'EOF'
{"name":"Fixture","current_scene":"Fixture","current_program_scene":"Fixture","scene_order":[{"name":"Fixture"}],"sources":[{"name":"Fixture","id":"scene","versioned_id":"scene","settings":{"items":[]},"enabled":true}],"groups":[],"transitions":[]}
EOF
export FIXTURE_PASSWORD=$("$node_bin" -e 'console.log(require("node:crypto").randomBytes(24).toString("base64url"))')
printf '{"server_enabled":true,"server_port":4455,"auth_required":true,"server_password":"%s","first_load":false}' "$FIXTURE_PASSWORD" > "$tmp/config/obs-studio/plugin_config/obs-websocket/config.json"
export FIXTURE_ROOT="$tmp" FIXTURE_TAKE="$take" FIXTURE_NODE="$node_bin" FIXTURE_CODE="$here"
export HOME="$tmp/home" XDG_CONFIG_HOME="$tmp/config" XDG_RUNTIME_DIR="$tmp/runtime" XDG_DATA_HOME="$tmp/home" XDG_CACHE_HOME="$tmp/home" XDG_STATE_HOME="$tmp/home" PULSE_SERVER="unix:$tmp/no-pulse" PIPEWIRE_REMOTE="no-pipewire" DBUS_SESSION_BUS_ADDRESS="unix:path=$tmp/no-bus" LIBGL_ALWAYS_SOFTWARE=1
unset WAYLAND_DISPLAY DISPLAY XAUTHORITY
ffmpeg -v error -f lavfi -i color=c=red:s=360x640:r=30 -t 0.3 -an -c:v libx264 "$tmp/takes/$take/neighbor.mp4"
ffmpeg -v error -f lavfi -i sine=frequency=440:sample_rate=48000 -t 3 -c:a pcm_s16le "$tmp/tone.wav"
sha256sum "$tmp/takes/$take/neighbor.mp4" > "$tmp/neighbor.sha"
if ! timeout -k 2s 25s unshare --user --map-root-user --net --fork --kill-child bash -euc '
 ip link set lo up
 test "$(ip -o link show | wc -l)" = 1
 test -z "$(ip route show)"
 xvfb-run -a env FIXTURE_ROOT="$FIXTURE_ROOT" bash "$FIXTURE_CODE/check-isolated-obs-display.sh"
'; then tail -85 "$tmp/obs.log" >&2; exit 1; fi
sha256sum -c --status "$tmp/neighbor.sha"
ffprobe -v error -show_entries stream=codec_name,codec_type,width,height -of compact "$tmp/confirmed.mp4"
ffmpeg -nostdin -v error -i "$tmp/confirmed.mp4" -map 0:v:0 -f null -
printf '%s\n' 'Isoliertes OBS: Hochformat lesbar, fremde Nachbardatei unverändert.'
if [[ "$#" = 1 ]]; then "$node_bin" "$here/check-isolated-obs-web.mjs"; fi
