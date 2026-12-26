#!/usr/bin/env bash
#
# run_two_devices.sh: play one scenario on two devices that react to each other.
#
# One Maestro flow drives one device. So a scenario alternates: a short flow on
# one device, a wait until the server has the result, a short flow on the other.
# Between two flows an app stays as the last flow left it. A form can stay open
# on one device while the other device changes the same thing.
#
# The server and both devices must already run, with the app installed.
# Two emulators: start_two_emulators.sh. Why it works this way, with measures:
# docs/projects/cloud-sync/research/X07-two-devices.md.
#
# Usage:
#   run_two_devices.sh --device-a ID --device-b ID [--output DIR] [--record] SCENARIO.sh
#     --output DIR  One folder per step: Maestro's log, screenshots and videos.
#     --record      Android only: a video of each step.
#
# A scenario is a Bash file that this script sources. It can call:
#   on A|B FLOW [KEY=VALUE...]        run a flow of .maestro/two-devices on one device
#   on_both FLOW [KEY=VALUE...]       run the same flow on both at the same time
#   wait_until SECONDS WHAT CMD...    repeat CMD every second until it succeeds;
#                                     CMD must have its own time limit (curl --max-time)
# The first step that fails ends the scenario. Nothing is tried again: a second
# try would meet a server that the first one already changed.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FLOWS_DIR="${FLOWS_DIR:-$SCRIPT_DIR/../.maestro/two-devices}"

log()   { echo "[two_devices] $*"; }
usage() { echo "run_two_devices.sh: $*" >&2; exit 2; }

DEVICE_A="" DEVICE_B="" SCENARIO="" RECORD=0
OUTPUT_DIR="${HOME}/.maestro/tests/two-devices"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --device-a|--device-b|--output)
      [ "$#" -ge 2 ] || usage "$1 requires a value"
      case "$1" in
        --device-a) DEVICE_A="$2" ;;
        --device-b) DEVICE_B="$2" ;;
        --output)   OUTPUT_DIR="$2" ;;
      esac
      shift
      ;;
    --record) RECORD=1 ;;
    -*) usage "unknown argument: $1" ;;
    *) [ -z "$SCENARIO" ] || usage "only one scenario per run"; SCENARIO="$1" ;;
  esac
  shift
done
[ -n "$DEVICE_A" ] && [ -n "$DEVICE_B" ] || usage "--device-a and --device-b are required"
[ "$DEVICE_A" != "$DEVICE_B" ] || usage "--device-a and --device-b are the same device"
[ -f "$SCENARIO" ] || usage "scenario not found: ${SCENARIO:-none given}"
command -v maestro >/dev/null 2>&1 || usage "maestro is not on PATH"

STEP=0
STARTED=$SECONDS

device_of() {
  case "$1" in
    A) echo "$DEVICE_A" ;;
    B) echo "$DEVICE_B" ;;
    *) usage "unknown device '$1' (expected A or B)" ;;
  esac
}

# Maestro shows the screen of the device that failed. The cause is often on the
# other one, so keep both.
finish() {
  local code=$? name
  trap - EXIT
  if [ "$code" -eq 0 ]; then
    log "PASSED: ${STEP} step(s) in $((SECONDS - STARTED)) s"
    exit 0
  fi
  if command -v adb >/dev/null 2>&1; then
    for name in A B; do
      timeout 20 adb -s "$(device_of "$name")" exec-out screencap -p \
        > "$OUTPUT_DIR/failed-$name.png" 2>/dev/null || true
    done
  fi
  log "FAILED at step ${STEP}, see $OUTPUT_DIR"
  exit "$code"
}

run_step() {
  local step="$1" name="$2" flow="$3" device directory video recorder="" status=0 began=$SECONDS pair
  shift 3
  device="$(device_of "$name")"
  directory="$OUTPUT_DIR/$(printf '%02d' "$step")-$name-$(basename "$flow" .yaml)"
  video="/sdcard/two-devices-$step.mp4"
  mkdir -p "$directory"

  local arguments=(--device "$device" test --test-output-dir "$directory")
  for pair in "$@"; do arguments+=(-e "$pair"); done

  if [ "$RECORD" -eq 1 ]; then
    # screenrecord stops by itself after 3 minutes, its maximum.
    adb -s "$device" shell screenrecord --size 540x1200 "$video" >/dev/null 2>&1 &
    recorder=$!
  fi

  maestro "${arguments[@]}" "$FLOWS_DIR/$flow" > "$directory/output.log" 2>&1 || status=$?

  if [ -n "$recorder" ]; then
    timeout 20 adb -s "$device" shell pkill -INT screenrecord >/dev/null 2>&1 || true
    wait "$recorder" || true
    timeout 60 adb -s "$device" pull "$video" "$directory/video.mp4" >/dev/null 2>&1 \
      || log "step $step $name: no video"
  fi

  if [ "$status" -ne 0 ]; then
    cat "$directory/output.log" >&2
    log "step $step $name $flow: FAILED after $((SECONDS - began)) s"
    return "$status"
  fi
  log "step $step $name $flow: passed in $((SECONDS - began)) s"
  # The repairs of type-text.yaml and log-in.yaml: a green step hides them.
  grep -E 'RETYPE|REOPEN' "$directory/output.log" || true
}

on() {
  STEP=$((STEP + 1))
  run_step "$STEP" "$@"
}

on_both() {
  local first second status=0
  STEP=$((STEP + 1))
  run_step "$STEP" A "$@" & first=$!
  run_step "$STEP" B "$@" & second=$!
  wait "$first" || status=$?
  wait "$second" || status=$?
  return "$status"
}

wait_until() {
  local limit="$1" what="$2" began=$SECONDS
  shift 2
  until "$@"; do
    if [ $((SECONDS - began)) -ge "$limit" ]; then
      log "waited $limit s in vain for: $what"
      return 1
    fi
    sleep 1
  done
  log "after $((SECONDS - began)) s: $what"
}

mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"
trap finish EXIT
log "A=$DEVICE_A B=$DEVICE_B scenario=$(basename "$SCENARIO" .sh)"
# shellcheck source=/dev/null
source "$SCENARIO"
