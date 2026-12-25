#!/usr/bin/env bash
#
# Proof of run_two_devices.sh and start_two_emulators.sh without a device: fake
# maestro, adb, avdmanager and emulator on PATH write what they are asked to do.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HARNESS="$SCRIPT_DIR/run_two_devices.sh"
EMULATORS="$SCRIPT_DIR/start_two_emulators.sh"
FLOWS="$SCRIPT_DIR/../.maestro/two-devices"
TEST_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/timecalendar-two-devices.XXXXXX")"
trap 'rm -rf "$TEST_ROOT"' EXIT

fail() {
  echo "[test_run_two_devices] FAIL: $*" >&2
  exit 1
}

mkdir -p "$TEST_ROOT/bin" "$TEST_ROOT/sdk/emulator"

# maestro --device ID test --test-output-dir DIR [-e K=V]... FLOW
cat > "$TEST_ROOT/bin/maestro" <<'SH'
#!/usr/bin/env bash
device="$2"
directory="$5"
[ -d "$directory" ] || { echo "no output folder: $directory" >&2; exit 90; }
flow="$(basename "${!#}" .yaml)"
shift 5
echo "start $device $flow ${*:1:$#-1}" >> "$CALLS"
if [ "$flow" = meet ]; then
  # Passes only when the same flow runs on the other device at the same time.
  touch "$STATE/meet-$device"
  for _ in $(seq 1 50); do
    [ "$(find "$STATE" -name 'meet-*' | wc -l)" -eq 2 ] && break
    sleep 0.1
  done
  [ "$(find "$STATE" -name 'meet-*' | wc -l)" -eq 2 ] || exit 91
fi
if [ "$flow" = "${FAIL_FLOW:-}" ] && [ "$device" = "${FAIL_DEVICE:-$device}" ]; then
  echo "assertion failed on $device"
  exit 7
fi
echo "${REPAIR:-}"
echo "end $device $flow" >> "$CALLS"
SH

cat > "$TEST_ROOT/bin/adb" <<'SH'
#!/usr/bin/env bash
echo "adb $*" >> "$CALLS"
case "$*" in
  *'exec-out screencap'*) echo "screen of $2" ;;
  *'pull'*) echo video > "$5" ;;
  *'getprop sys.boot_completed'*) [ "$2" = "${DEAD_DEVICE:-}" ] || echo 1 ;;
esac
SH

cat > "$TEST_ROOT/bin/avdmanager" <<'SH'
#!/usr/bin/env bash
echo "avdmanager $*" >> "$CALLS"
SH
cat > "$TEST_ROOT/sdk/emulator/emulator" <<'SH'
#!/usr/bin/env bash
echo "emulator $*" >> "$CALLS"
echo 'the log of the emulator'
[ -z "${CRASH:-}" ] || exit 1
# Alive until the test ends, like a real one.
while [ -d "$(dirname "$0")" ]; do sleep 0.2; done
SH
chmod +x "$TEST_ROOT"/bin/* "$TEST_ROOT/sdk/emulator/emulator"

# play NAME EXPECTED_STATUS [OPTION...]: plays the scenario read from stdin.
play() {
  local name="$1" expected="$2" status=0
  shift 2
  CASE="$TEST_ROOT/$name"
  mkdir -p "$CASE/state"
  : > "$CASE/calls"
  cat > "$CASE/scenario.sh"
  PATH="$TEST_ROOT/bin:$PATH" CALLS="$CASE/calls" STATE="$CASE/state" \
    "$HARNESS" --device-a phone-a --device-b phone-b --output "$CASE/out" "$@" \
    "$CASE/scenario.sh" > "$CASE/output" 2>&1 || status=$?
  [ "$status" -eq "$expected" ] || \
    fail "$name returned $status instead of $expected: $(cat "$CASE/output")"
}

assert_calls() {
  [ "$(grep -v '^adb' "$CASE/calls" || true)" = "$1" ] || \
    fail "$(basename "$CASE"): unexpected calls: $(cat "$CASE/calls")"
}

# --- One flow after the other, on the device named by the step ----------------
play alternates 0 <<'SH'
on A write.yaml "NAME=two words" OTHER=1
on B read.yaml
SH
assert_calls 'start phone-a write -e NAME=two words -e OTHER=1
end phone-a write
start phone-b read 
end phone-b read'
[ -f "$CASE/out/01-A-write/output.log" ] && [ -f "$CASE/out/02-B-read/output.log" ] || \
  fail 'the steps do not have a folder each'
grep -q 'PASSED: 2 step(s)' "$CASE/output" || fail 'the end of the scenario was not reported'

# --- A repair inside a green step is reported ---------------------------------
REPAIR='REOPEN: the browser' play repaired 0 <<'SH'
on A write.yaml
SH
grep -q 'REOPEN: the browser' "$CASE/output" || fail 'the repair of a green step was not reported'

# --- Both at the same time ----------------------------------------------------
play both_meet 0 <<'SH'
on_both meet.yaml
SH

# A failure on either device ends the scenario, after the other one has finished.
for device in phone-a phone-b; do
  FAIL_FLOW=meet FAIL_DEVICE="$device" play "both_fail_$device" 7 <<'SH'
on_both meet.yaml
on A never.yaml
SH
  ! grep -q never "$CASE/calls" || fail "the scenario went on after $device failed"
  [ "$(grep -c '^end' "$CASE/calls")" -eq 1 ] || fail 'the other device was not waited for'
done

# --- The wait for the server --------------------------------------------------
play waits 0 <<'SH'
tries=0
third_time() { tries=$((tries + 1)); [ "$tries" -ge 3 ]; }
on A write.yaml
wait_until 10 "the server has it" third_time
on B read.yaml
SH
grep -Eq 'after [0-9]+ s: the server has it' "$CASE/output" || fail 'the wait was not reported'

play waits_in_vain 1 <<'SH'
on A write.yaml
wait_until 1 "the server has it" false
on B read.yaml
SH
grep -q 'in vain for: the server has it' "$CASE/output" || fail 'the missing answer was not named'
! grep -q 'phone-b read' "$CASE/calls" || fail 'B ran although the server never had the change'

# --- A failed step: no second try, the log, and a picture of both screens -----
FAIL_FLOW=write play failed_step 7 <<'SH'
on A write.yaml
on B read.yaml
SH
[ "$(grep -c '^start' "$CASE/calls")" -eq 1 ] || fail 'a failed step was tried again or skipped'
grep -q 'assertion failed on phone-a' "$CASE/output" || fail "Maestro's log was not shown"
grep -q 'FAILED at step 1' "$CASE/output" || fail 'the failed step was not named'
[ "$(cat "$CASE/out/failed-A.png")" = 'screen of phone-a' ] && \
  [ "$(cat "$CASE/out/failed-B.png")" = 'screen of phone-b' ] || \
  fail 'the screens of both devices were not kept'

# --- Videos, only when asked --------------------------------------------------
play video 0 --record <<'SH'
on B read.yaml
SH
[ -f "$CASE/out/01-B-read/video.mp4" ] || fail 'no video of the step'
play no_video 0 <<'SH'
on B read.yaml
SH
! grep -q screenrecord "$CASE/calls" || fail 'a video was recorded without --record'

# --- Wrong use ----------------------------------------------------------------
play wrong_device 2 <<'SH'
on C read.yaml
SH
play same_device 2 --device-b phone-a <<'SH'
on A read.yaml
SH
[ ! -s "$CASE/calls" ] || fail 'one device was accepted twice'

# --- The real scenarios only name flows that exist ----------------------------
scenarios="$(cd "$SCRIPT_DIR/two-devices" && ls ./*.sh)"
[ "$scenarios" = './shared-calendar-name.sh
./sign-in-and-find-my-data.sh
./sign-out-and-choose.sh' ] || fail "unexpected scenarios: $scenarios"
for scenario in "$SCRIPT_DIR"/two-devices/*.sh; do
  bash -n "$scenario"
  for flow in $(grep -Eo '[a-z0-9-]+\.yaml' "$scenario" | sort -u); do
    [ -f "$FLOWS/$flow" ] || fail "$(basename "$scenario") names a missing flow: $flow"
  done
done

# --- Two emulators ------------------------------------------------------------
echo app > "$TEST_ROOT/app.apk"
echo '0.50 1.00 1.00 1/1 1' > "$TEST_ROOT/calm"
echo '9999.00 1.00 1.00 1/1 1' > "$TEST_ROOT/busy"
boot() {
  local name="$1" expected="$2" status=0
  shift 2
  CASE="$TEST_ROOT/boot-$name"
  mkdir -p "$CASE"
  : > "$CASE/calls"
  env PATH="$TEST_ROOT/bin:$PATH" CALLS="$CASE/calls" ANDROID_HOME="$TEST_ROOT/sdk" \
    ANDROID_AVD_HOME="$CASE/avd" LOAD_FILE="$TEST_ROOT/calm" "$@" \
    "$EMULATORS" "$TEST_ROOT/app.apk" "$CASE/logs" > "$CASE/output" 2>&1 || status=$?
  [ "$status" -eq "$expected" ] || fail "boot $name returned $status instead of $expected: $(cat "$CASE/output")"
}

boot both 0
for port in 5554 5556; do
  grep -q -- "avdmanager create avd --name two-devices-$port" "$CASE/calls" || fail "no device for $port"
  grep -q "emulator-$port ready" "$CASE/output" || fail "emulator-$port was not reported"
  grep -q "adb -s emulator-$port shell settings put global window_animation_scale 0" "$CASE/calls" || \
    fail "animations are still on for $port"
  grep -q "adb -s emulator-$port shell settings put global hide_error_dialogs 1" "$CASE/calls" || \
    fail "Android's own windows can still cover the app on $port"
  grep -q "adb -s emulator-$port install -r $TEST_ROOT/app.apk" "$CASE/calls" || fail "no app on $port"
done
grep -q 'calm after' "$CASE/output" || fail 'a calm runner was not reported'

boot busy 0 LOAD_FILE="$TEST_ROOT/busy" CALM_LIMIT=1
grep -q 'still busy after 1 s (load 9999.00), going on' "$CASE/output" || fail 'a busy runner was not reported'

boot never 1 DEAD_DEVICE=emulator-5556 BOOT_LIMIT=1
grep -q 'emulator-5556 did not boot' "$CASE/output" || fail 'the dead emulator was not named'
grep -q 'the log of the emulator' "$CASE/output" || fail "the dead emulator's log was not shown"

# An emulator that stops at once is reported at once, not after the limit.
boot crash 1 DEAD_DEVICE=emulator-5554 CRASH=1 BOOT_LIMIT=60
grep -Eq 'given up after [0-9] s' "$CASE/output" || fail 'a stopped emulator was waited for'

echo '[test_run_two_devices] PASS'
