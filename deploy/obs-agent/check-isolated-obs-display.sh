#!/usr/bin/env bash
/usr/bin/obs --multi --disable-shutdown-check --profile Fixture --collection Fixture --scene Fixture >"$FIXTURE_ROOT/obs.log" 2>&1 &
obs_pid=$!
trap 'kill "$obs_pid" 2>/dev/null || true' EXIT
"$FIXTURE_NODE" "$FIXTURE_CODE/check-isolated-obs-take.mjs" && exit 0
xwininfo -root -tree | grep -Ei 'OBS|error|Setup|Wizard|invalid' | head -22 >&2
exit 1
