#!/usr/bin/env bash
#
# start_two_emulators.sh: boot two Android emulators at the same time and wait
# until both are ready. For the CI runner: it makes new virtual devices with the
# names below, and changes nothing else.
#
# The SDK packages must be installed: emulator, platform-tools and $SYSTEM_IMAGE.
# The image needs Google APIs: the plain image has no Chrome for sign-in.
#
# Usage: start_two_emulators.sh [LOG_DIR]
# The devices are emulator-5554 and emulator-5556.

set -euo pipefail

SYSTEM_IMAGE="${SYSTEM_IMAGE:-system-images;android-34;google_apis;x86_64}"
MEMORY_MB="${MEMORY_MB:-2048}"
BOOT_LIMIT="${BOOT_LIMIT:-300}"
LOG_DIR="${1:-${TMPDIR:-/tmp}/two-emulators}"
SDK="${ANDROID_HOME:?ANDROID_HOME is not set}"
# avdmanager and the emulator do not look in the same default folder.
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
mkdir -p "$LOG_DIR" "$ANDROID_AVD_HOME"

start() {
  local port="$1" name="two-devices-$1"
  echo no | avdmanager create avd --name "$name" --package "$SYSTEM_IMAGE" --device pixel_6 >/dev/null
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
      echo "[two_emulators] $device did not boot, given up after $SECONDS s" >&2
      tail -n 40 "$LOG_DIR/two-devices-$1.log" >&2
      return 1
    fi
    sleep 2
  done
  for setting in window_animation_scale transition_animation_scale animator_duration_scale; do
    timeout 20 adb -s "$device" shell settings put global "$setting" 0
  done
  echo "[two_emulators] $device ready after $SECONDS s"
}

start 5554
first=$EMULATOR_PID
start 5556
second=$EMULATOR_PID
wait_for_boot 5554 "$first"
wait_for_boot 5556 "$second"
