#!/usr/bin/env bash
# Plays the proof with the usual harness, and copies the database of the app after
# each journey. Usage: run.sh <apk>
set -uo pipefail
root="$PWD"
apk="$1"
export PROOF_OUT=/tmp/proof
mkdir -p "$PROOF_OUT/shots" "$PROOF_OUT/db" "$PROOF_OUT/bin"

adb root
adb wait-for-device
adb install -r "$apk" || exit 1

# run_e2e.sh calls `maestro test <journey>`: this one plays it, then copies the database.
PROOF_MAESTRO="$(command -v maestro)"
export PROOF_MAESTRO
cat > "$PROOF_OUT/bin/maestro" <<'WRAP'
#!/usr/bin/env bash
"$PROOF_MAESTRO" "$@"
code=$?
name="$(basename "${!#}" .yaml)"
app=/data/data/fr.samuelprak.timecalendar.dev/files/SQLite
mkdir -p "$PROOF_OUT/db/$name"
{
  adb shell ls -la "$app"
  for file in timecalendar.db timecalendar.db-wal timecalendar.db-shm; do
    adb pull "$app/$file" "$PROOF_OUT/db/$name/$file"
  done
  timeout 30 adb shell uiautomator dump /sdcard/screen.xml
  adb pull /sdcard/screen.xml "$PROOF_OUT/db/$name/screen.xml"
} >> "$PROOF_OUT/copies.log" 2>&1 < /dev/null
exit "$code"
WRAP
chmod +x "$PROOF_OUT/bin/maestro"
export PATH="$PROOF_OUT/bin:$PATH"

cd "$PROOF_OUT/shots" || exit 1
MAESTRO_DIR="$root/mobile/.maestro/proof" "$root/mobile/e2e/run_e2e.sh" --startup-attempts 2
played=$?
adb logcat -d -v time '*:W' > "$PROOF_OUT/logcat.txt" 2>&1
python3 "$root/mobile/.maestro/proof/compare.py" "$PROOF_OUT/db" | tee "$PROOF_OUT/compare.txt"
compared=${PIPESTATUS[0]}
echo "PROOF journeys=$played database=$compared"
[ "$played" -eq 0 ] && [ "$compared" -eq 0 ]
