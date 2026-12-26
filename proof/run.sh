#!/usr/bin/env bash
# Plays the starts of the real app. UPDATES=1: with an update already downloaded.
set -uo pipefail
IN=/tmp/in; OUT=/tmp/shots; mkdir -p "$OUT"
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$(ls -d "$IN"/*.app)"
ID="$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")"
if [ "${UPDATES:-0}" = 1 ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=Proof" -keyout /tmp/key.pem -out /tmp/cert.pem \
    -addext "keyUsage=critical,digitalSignature" -addext "extendedKeyUsage=critical,codeSigning" -addext "basicConstraints=critical,CA:FALSE" 2>/dev/null
  python3 "$HERE/update-server.py" "$IN/update" /tmp/key.pem "$IN/config.json" > /tmp/server.log 2>&1 &
fi
python3 - "$APP" "$MODES" "${UPDATES:-0}" <<'PY'
import glob, plistlib, sys
app, modes, updates = sys.argv[1:]
def edit(path, change):
    p = plistlib.load(open(path, "rb")); change(p); plistlib.dump(p, open(path, "wb"))
edit(f"{app}/Info.plist", lambda p: p.update(UIBackgroundModes=modes.split()))
if updates == "1":
    edit(glob.glob(f"{app}/Expo.plist")[0], lambda p: p.update({
        "EXUpdatesEnabled": True, "EXUpdatesURL": "http://localhost:8099/manifest", "EXUpdatesRuntimeVersion": "proof",
        "EXUpdatesCheckOnLaunch": "ALWAYS", "EXUpdatesLaunchWaitMs": 0,
        "EXUpdatesCodeSigningCertificate": open("/tmp/cert.pem").read(),
        "EXUpdatesCodeSigningMetadata": {"keyid": "main", "alg": "rsa-v1_5-sha256"}}))
PY
codesign -d --entitlements - --xml "$APP" > /tmp/ent.plist 2>/dev/null; codesign -s - -f --preserve-metadata=entitlements "$APP"
UDID="$(xcrun simctl list devices available --json | python3 -c '
import json,re,sys
c=[]
for r,ds in json.load(sys.stdin)["devices"].items():
  m=re.search(r"iOS-([0-9-]+)$",r)
  if m: c+=[(tuple(map(int,m[1].split("-"))),d["name"],d["udid"]) for d in ds if "iPhone" in d["name"]]
v=max(x[0] for x in c); print(sorted(x for x in c if x[0]==v)[0][2])')"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl install "$UDID" "$APP"
S="xcrun simctl"
PREFS="$($S get_app_container "$UDID" "$ID" data)/Library/Preferences/$ID"
clear_steps() { $S spawn "$UDID" defaults delete "$PREFS" background-steps 2>/dev/null; }
steps() {
  $S spawn "$UDID" defaults export "$PREFS" - | python3 -c '
import plistlib, sys
s = plistlib.loads(sys.stdin.buffer.read()).get("background-steps", [])
for x in s: print("  +%6d ms  %s" % (x["at"] - s[0]["at"], x["name"]))
print("  JavaScript starts:", sum(x["name"] == "JavaScript started" for x in s))'
}
pid() { $S spawn "$UDID" launchctl list | awk -v id="$ID" 'index($3, id) { print $1 }' | head -1; }
open_app() { $S launch "$UDID" "$ID" > /dev/null; }
shot() { $S io "$UDID" screenshot "$OUT/$1.png" > /dev/null 2>&1; echo "  screenshot $1"; }
away() { $S launch "$UDID" com.apple.Preferences > /dev/null; sleep 4; }
push() { echo '{"aps":{"content-available":1},"gcm.message_id":"'$RANDOM'"}' > /tmp/p.apns; $S push "$UDID" "$ID" /tmp/p.apns > /dev/null; }
flag() { $S spawn "$UDID" defaults write "$PREFS" "$1" "$2" "$3"; }
unhold() { $S spawn "$UDID" defaults delete "$PREFS" proof-hold 2>/dev/null; }
# iOS starts the stopped app in the background (the simulator does it for a push).
# HOLD=1: no window connects. The message itself is given by the proof code.
wake() { flag proof-message -bool true; [ "${HOLD:-1}" = 0 ] || flag proof-hold -bool true; push; }
stop() { local p; p="$(pid)"; case "$1" in system) kill -9 "$p" ;; hand) $S terminate "$UDID" "$ID" ;; esac; sleep 2; }
begin() { echo; echo "##### $1"; }

if [ "${PLAY:-starts}" = taps ]; then . "$HERE/taps.sh"; sleep 40; for f in ~/Library/Logs/DiagnosticReports/*imeCal*.ips; do [ -f "$f" ] && python3 "$HERE/crash.py" "$f"; done; exit 0; fi
if [ "$PLAY" = crash ]; then . "$HERE/crash.sh"; exit 0; fi

begin "first launch"
open_app; sleep 15; shot first
if [ "${UPDATES:-0}" = 1 ]; then stop hand; open_app; sleep 12; cat /tmp/server.log | cut -c1-120 | sort | uniq -c | head; fi

begin "in memory, message of simctl"; away; clear_steps; push; sleep 6; steps
begin "in memory, message given to the app"; open_app; sleep 3; away; clear_steps; flag proof-message -bool true; sleep 6; steps; open_app; sleep 4; steps; shot suspended
begin "stopped by the system, no window"; away; stop system; clear_steps; wake; sleep 10; echo "  pid '$(pid)'"; steps
begin "then opened"; open_app; sleep 5; steps; shot after-start; sleep 8; shot after-start-later; steps; unhold
begin "stopped by the system, iOS connects a window"; away; stop system; clear_steps; HOLD=0 wake; sleep 10; steps; open_app; sleep 4; steps; shot background-window
begin "closed by hand, no message given (control)"; away; stop hand; clear_steps; push; sleep 6; echo "  pid '$(pid)'"; steps; open_app; sleep 5; shot by-hand
for wait in 0 0.4 1 2; do
  begin "opened $wait s after the message"; away; stop system; clear_steps
  wake; sleep "$wait"; open_app; sleep 7; steps; shot "during-$wait"; unhold
done
begin "opened by the student, message in the same moment"; away; stop system; clear_steps; flag proof-message -bool true; open_app; sleep 7; steps; shot before
if [ "${UPDATES:-0}" = 1 ]; then
  begin "opened while the bundle is not known"; away; stop system; clear_steps
  flag proof-delay -float 8; wake; sleep 4; open_app; sleep 2; shot waiting; sleep 9; steps; shot waited; unhold
fi
begin "crashes"; sleep 40; ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i timecal || echo "  none"
for f in ~/Library/Logs/DiagnosticReports/*imeCal*.ips; do [ -f "$f" ] && python3 "$HERE/crash.py" "$f"; done
begin "windows"; $S spawn "$UDID" log show --last 9m --style compact --predicate 'eventMessage CONTAINS "PROOF "' 2>/dev/null | grep -v "launch options" | cut -c1-23,60-220 | tail -40
