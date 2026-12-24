#!/usr/bin/env bash
# before.apk and after.apk hold the same native code. Only the JavaScript differs.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$1"; APKS="$2"
APP=fr.samuelprak.timecalendar.dev
mkdir -p "$OUT"; cd "$OUT"
finish() { local code=$?; adb exec-out screencap -p > last-screen.png || true; adb logcat -d > logcat.txt || true; find ~/.maestro/tests -name '*.png' -exec cp {} . \; || true; ls; echo "exit $code"; exit "$code"; }
trap finish EXIT
calm() { local i load; for i in $(seq 60); do read -r load _ < /proc/loadavg; [ "${load%.*}" -lt "$1" ] && break; sleep 5; done; echo "load $load"; }
flow() { echo "== $1 $2"; maestro test -e NAME="$1" "$HERE/$2.yaml"; }
adb shell settings put global hide_error_dialogs 1
calm 3

echo "== the old code"
adb install -r "$APKS/before.apk"
flow before import
flow before exams
flow before no-mark
flow before agenda
flow before mark
flow before marked
echo "== the new code, over the data of the old one"
adb install -r "$APKS/after.apk"
flow after exams
flow after marked
flow after agenda
echo "== the new code, new phone"
flow after-new import
flow after-new exams
flow after-new no-mark
