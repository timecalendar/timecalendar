#!/usr/bin/env bash
# Which stopped states does the simulator start for a message?
set -uo pipefail
ID=app.example.probe
W="$(mktemp -d)"
cd "$(dirname "$0")"
sw_vers; xcodebuild -version; xcrun simctl list runtimes available

mkdir -p "$W/Probe.app"
xcrun -sdk iphonesimulator swiftc -parse-as-library -module-name Probe -swift-version 5 \
  -target arm64-apple-ios17.0-simulator App.swift -o "$W/Probe.app/Probe" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$PWD/entitlements.plist" || exit 1
VARIANTS="fetch early"
variant() { # name, background modes
  cp -R "$W/Probe.app" "$W/$1.app"
  python3 - "$W/$1.app/Info.plist" "$1" "$2" <<'PY'
import plistlib, sys
out, name, modes = sys.argv[1:]
p = plistlib.load(open("Info.plist", "rb"))
p["CFBundleIdentifier"] = "app.example.probe." + name
p["UIBackgroundModes"] = modes.split()
if name == "early": p["RegistersEarly"] = True
plistlib.dump(p, open(out, "wb"))
PY
  codesign -s - -f "$W/$1.app"
}
ALL="remote-notification fetch processing audio location voip external-accessory bluetooth-central bluetooth-peripheral"
variant fetch "remote-notification fetch"
variant early "remote-notification fetch"

UDID="$(xcrun simctl list devices available --json | python3 -c '
import json,re,sys
c=[]
for r,ds in json.load(sys.stdin)["devices"].items():
  m=re.search(r"iOS-([0-9-]+)$",r)
  if m: c+=[(tuple(map(int,m[1].split("-"))),d["name"],d["udid"]) for d in ds if "iPhone" in d["name"]]
v=max(x[0] for x in c); print(sorted(x for x in c if x[0]==v)[0][2])')"
boot() {
  xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b >/dev/null
  [ "${APSD:-on}" = on ] || ../mobile/e2e/quiesce-ios-simulator.sh "$UDID" >/dev/null || echo "quiesce failed"
  sleep 15
}
boot
for v in $VARIANTS; do xcrun simctl install "$UDID" "$W/$v.app"; done

file() { echo "$(xcrun simctl get_app_container "$UDID" "app.example.probe.$1" data)/Documents/steps.txt"; }
pid() { xcrun simctl spawn "$UDID" launchctl list | awk -v id="app.example.probe.$1" 'index($3, id) { print $1 }'; }
echo '{"aps":{"content-available":1},"gcm.message_id":"1","word":"probeword"}' > "$W/p.apns"
xcrun simctl spawn "$UDID" log stream --level debug --style compact --predicate \
  "process == 'CoreSimulatorBridge' OR process == 'Probe' OR eventMessage CONTAINS 'on-device' OR eventMessage CONTAINS 'probeword' OR (eventMessage CONTAINS 'app.example.probe' AND subsystem CONTAINS 'UserNotif')" > "$W/stream.log" 2>/dev/null &
sleep 3
v=fetch
play() {
  rm -f "$(file $v)"; echo "##### $1"; a="$(wc -l < "$W/stream.log" | tr -d " ")"
  xcrun simctl push "$UDID" "app.example.probe.$v" "$W/p.apns"; sleep 6
  cat "$(file $v)" 2>/dev/null; echo "--- log"
  tail -n "+$a" "$W/stream.log" | grep -vE "launchservices|CFBundle|\[com.apple.xpc:|defaults:" | grep -iE "CoreSimulatorBridge|notif|push|remote|content-avail|on-device|probeword|BSAction" | cut -c12-24,30-330 | awk "NR<=70"
}
xcrun simctl launch "$UDID" "app.example.probe.$v" >/dev/null; sleep 5; cat "$(file $v)"; play open
xcrun simctl launch "$UDID" com.apple.Preferences >/dev/null; sleep 6; play suspended
kill -9 "$(pid $v)"; sleep 2; play stopped
