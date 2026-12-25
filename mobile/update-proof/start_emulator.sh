#!/usr/bin/env bash
# One emulator, from mobile/e2e/start_two_emulators.sh. Usage: start_emulator.sh APK [LOG_DIR]

set -euo pipefail

SYSTEM_IMAGE="${SYSTEM_IMAGE:-system-images;android-34;google_apis;x86_64}"
MEMORY_MB="${MEMORY_MB:-2048}"
BOOT_LIMIT="${BOOT_LIMIT:-300}"
CALM_LIMIT="${CALM_LIMIT:-300}"
LOAD_FILE="${LOAD_FILE:-/proc/loadavg}"
APK="${1:-}"
[ -f "$APK" ] || { echo "usage: start_two_emulators.sh APK [LOG_DIR]" >&2; exit 2; }
LOG_DIR="${2:-${TMPDIR:-/tmp}/two-emulators}"
SDK="${ANDROID_HOME:?ANDROID_HOME is not set}"
# avdmanager and the emulator do not look in the same default folder.
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
mkdir -p "$LOG_DIR" "$ANDROID_AVD_HOME"

log() { echo "[two_emulators] $*"; }

start() {
  local port="$1" name="two-devices-$1"
  avdmanager create avd --name "$name" --package "$SYSTEM_IMAGE" --device pixel_6 >/dev/null <<< no
  # Same options as the nightly job (android-emulator-runner's defaults).
  nohup "$SDK/emulator/emulator" -avd "$name" -port "$port" -cores 2 -memory "$MEMORY_MB" \
    -no-window -gpu swiftshader_indirect -no-snapshot -noaudio -no-boot-anim \
    > "$LOG_DIR/$name.log" 2>&1 &
  EMULATOR_PID=$!
}

wait_for_boot() {
  local device="emulator-$1" pid="$2" setting
  until [ "$(timeout 10 adb -s "$device" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
    if ! kill -0 "$pid" 2>/dev/null || [ "$SECONDS" -ge "$BOOT_LIMIT" ]; then
      log "$device did not boot, given up after $SECONDS s" >&2
      tail -n 40 "$LOG_DIR/two-devices-$1.log" >&2
      return 1
    fi
    sleep 2
  done
  for setting in window_animation_scale transition_animation_scale animator_duration_scale; do
    timeout 20 adb -s "$device" shell settings put global "$setting" 0
  done
  # On a busy runner Android says "System UI isn't responding" in a window that
  # covers the app. Without the window it restarts what is stuck.
  timeout 20 adb -s "$device" shell settings put global hide_error_dialogs 1
  log "$device ready after $SECONDS s"
}

# After the boot, Android works in the background for minutes. A flow that starts
# meanwhile meets an app that does not answer.
wait_for_calm() {
  local processors load limit=$((SECONDS + CALM_LIMIT))
  processors="$(nproc)"
  while read -r load _ < "$LOAD_FILE" && [ "${load%.*}" -ge "$processors" ]; do
    if [ "$SECONDS" -ge "$limit" ]; then
      log "still busy after $CALM_LIMIT s (load $load), going on"
      return 0
    fi
    sleep 5
  done
  log "calm after $SECONDS s (load $load)"
}

start 5554
first=$EMULATOR_PID
wait_for_boot 5554 "$first"

timeout 300 adb -s emulator-5554 install -r "$APK"
log "app installed after $SECONDS s"
wait_for_calm
