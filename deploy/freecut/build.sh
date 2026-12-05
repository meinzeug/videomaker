#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$repo/deploy/freecut/source.env"
[[ "$FREECUT_REVISION" =~ ^[0-9a-f]{40}$ ]]
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
git -C "$tmp" init -q
git -C "$tmp" fetch --no-tags --depth=1 https://github.com/meinzeug/freecut.git "$FREECUT_REVISION"
git -C "$tmp" checkout -q --detach FETCH_HEAD
test "$(git -C "$tmp" rev-parse HEAD)" = "$FREECUT_REVISION"
git -C "$tmp" apply --check "$repo/deploy/freecut/studio.patch"
git -C "$tmp" apply "$repo/deploy/freecut/studio.patch"
(
 cd "$tmp"
 npm_config_onnxruntime_node_install_cuda=skip npm ci --no-audit --no-fund
 VIDEOMAKER_EDITOR_BUILD=1 npm run build
)
node "$repo/deploy/freecut/install-assets.mjs" "$tmp/dist-studio" "$repo/public/editor-assets" "$FREECUT_REVISION"
cp "$repo/deploy/freecut/LICENSE" "$repo/public/editor-assets/LICENSE-FreeCut.txt"
