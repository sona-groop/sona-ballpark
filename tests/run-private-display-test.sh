#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Carol and Josh (jhdrummer3).
# Runs the Linux game's self-test on a hidden screen (Xvfb), with its own home, config and
# runtime folders and its own D-Bus session. It never touches the real desktop, screen reader
# or accessibility bus. With BP_TEST_AUDIO=1 and BP_PIPER set, the real announcer voices speak,
# into a silent output, and BP_KEEP_WAV keeps what they said.
# With BP_SOAK=seconds it plays a real game at normal speed instead, and reports open files and any time the game stops.
#   nix-shell -p gjs gtk3 libsoup_3 glib-networking gst_all_1.gstreamer gst_all_1.gst-plugins-base gst_all_1.gst-plugins-good xvfb dbus gobject-introspection --run 'bash tests/run-private-display-test.sh'
set -euo pipefail
echo 900 > /proc/self/oom_score_adj 2>/dev/null || true   # if memory runs out, this test stops first, not the screen reader
cd "$(dirname "$0")/.."
T=$(mktemp -d /tmp/bp-test.XXXXXX)
trap 'kill ${XPID:-} 2>/dev/null || true; rm -rf "$T"' EXIT
mkdir -p "$T/home" "$T/run" "$T/config" "$T/data" "$T/cache"; chmod 700 "$T/run"
[ -n "${BP_VOICE_CACHE:-}" ] && mkdir -p "$T/data/sona-ballpark" && cp -r "$BP_VOICE_CACHE" "$T/data/sona-ballpark/voices"
exec 3>"$T/displayno"
Xvfb -displayfd 3 -screen 0 1280x1024x24 -nolisten tcp >/dev/null 2>&1 &
XPID=$!
for _ in $(seq 50); do [ -s "$T/displayno" ] && break; sleep 0.1; done
D=":$(cat "$T/displayno")"; [ "$D" != ":0" ] || { echo "Refusing to use the real display"; exit 1; }
SELF=1; [ -n "${BP_SOAK:-}" ] && SELF=
QUIET=BP_SILENT; [ -n "${BP_TEST_AUDIO:-}" ] && QUIET=BP_TEST_AUDIO
env -i PATH="$PATH" GI_TYPELIB_PATH="${GI_TYPELIB_PATH:-}" XDG_DATA_DIRS="${XDG_DATA_DIRS:-}" GST_PLUGIN_SYSTEM_PATH_1_0="${GST_PLUGIN_SYSTEM_PATH_1_0:-}" GIO_EXTRA_MODULES="${GIO_EXTRA_MODULES:-}" \
  HOME="$T/home" XDG_RUNTIME_DIR="$T/run" XDG_CONFIG_HOME="$T/config" XDG_DATA_HOME="$T/data" XDG_CACHE_HOME="$T/cache" \
  DISPLAY="$D" NO_AT_BRIDGE=1 "$QUIET=1" BP_SELFTEST="$SELF" BP_SOAK="${BP_SOAK:-}" BP_SHOTS="${BP_SHOTS:-}" BP_PIPER="${BP_PIPER:-}" BP_KEEP_WAV="${BP_KEEP_WAV:-}" BP_SELFTEST_CALLS="${BP_SELFTEST_CALLS:-}" \
  dbus-run-session -- timeout $(( ${BP_SOAK:-0} + 900 )) gjs linux/main.js 2>&1 | grep -E 'SELFTEST|SOAK|fell back|Error' | grep -v Gtk-WARNING | head -80
echo "Sound files made: $(ls "$T/cache/sona-ballpark/sounds-"* 2>/dev/null | wc -l)"
