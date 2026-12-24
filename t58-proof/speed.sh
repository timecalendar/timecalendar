#!/usr/bin/env bash
# before.apk and after.apk hold the same native code. Only the JavaScript differs.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$1"; APKS="$2"
APP=fr.samuelprak.timecalendar.dev
mkdir -p "$OUT"; cd "$OUT"
finish() { local code=$?; adb exec-out screencap -p > last-screen.png || true; adb logcat -d > logcat.txt || true; echo "exit $code"; exit "$code"; }
trap finish EXIT
calm() { local i load; for i in $(seq 60); do read -r load _ < /proc/loadavg; [ "${load%.*}" -lt "$1" ] && break; sleep 5; done; echo "load $load"; }
flow() { echo "== $1 $2"; maestro test -e NAME="$1" "$HERE/$2.yaml"; }
adb shell settings put global hide_error_dialogs 1
calm 3

echo "== speed on Hermes, alone"
adb install -r "$APKS/bench.apk"
calm 2
for turn in 1 2 3; do
  adb shell am force-stop $APP; adb logcat -c
  adb shell monkey -p $APP -c android.intent.category.LAUNCHER 1 >/dev/null
  for _ in $(seq 120); do adb logcat -d | grep -qE "T58 (DONE|CRASH)" && break; sleep 3; done
  echo "-- turn $turn"; adb logcat -d | grep -o "T58 .*" | tee "bench-$turn.txt"
  grep -q "T58 DONE" "bench-$turn.txt"
done
adb exec-out screencap -p > bench.png
