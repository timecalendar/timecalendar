#!/usr/bin/env bash
# Which stopped states does the simulator start for a message?
set -uo pipefail
ID=app.example.probe
W="$(mktemp -d)"
cd "$(dirname "$0")"
sw_vers; xcodebuild -version; xcrun simctl list runtimes available

mkdir -p "$W/Probe.app"
cp Info.plist "$W/Probe.app/"
xcrun -sdk iphonesimulator swiftc -parse-as-library -module-name Probe -swift-version 5 \
  -target arm64-apple-ios17.0-simulator App.swift -o "$W/Probe.app/Probe" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$PWD/entitlements.plist" || exit 1
codesign -s - -f "$W/Probe.app"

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
xcrun simctl install "$UDID" "$W/Probe.app"

steps() { cat "$(xcrun simctl get_app_container "$UDID" $ID data)/Documents/steps.txt" 2>/dev/null; }
clear_steps() { rm -f "$(xcrun simctl get_app_container "$UDID" $ID data)/Documents/steps.txt"; }
running() { xcrun simctl spawn "$UDID" launchctl list | awk -v id="$ID" 'index($3, id) { print $1 }'; }
push() { # name kind
  case "$2" in
    silent) aps='{"content-available":1}' ;;
    alert) aps='{"alert":{"title":"a","body":"b"},"content-available":1}' ;;
  esac
  echo "{\"aps\":$aps,\"gcm.message_id\":\"1\",\"probe\":\"$1\"}" > "$W/p.apns"
  xcrun simctl push "$UDID" $ID "$W/p.apns"
}
suspend() { # Home, by opening another app
  xcrun simctl launch "$UDID" $ID >/dev/null; sleep 6
  xcrun simctl launch "$UDID" com.apple.Preferences >/dev/null; sleep 12
}
stop() {
  local p; p="$(running)"
  case "$1" in
    suspended) ;;
    terminate) xcrun simctl terminate "$UDID" $ID ;;
    kill9) kill -9 "$p" ;;
    launchctl) xcrun simctl spawn "$UDID" launchctl kill SIGKILL "$(xcrun simctl spawn "$UDID" launchctl list | awk -v id="$ID" 'index($3,id){print "user/foreground/"$3}')" ;;
    reboot) xcrun simctl shutdown "$UDID"; boot ;;
  esac
  sleep 5
}
for how in suspended kill9 launchctl terminate reboot; do
  for kind in silent alert; do
    echo; echo "##### $how, $kind"
    suspend; stop "$how"; clear_steps
    echo "pid before the message: '$(running)'"
    push "$how-$kind" "$kind"; sleep 20
    echo "pid after: '$(running)'"; echo "--- steps after the message"; steps
    xcrun simctl launch "$UDID" $ID >/dev/null; sleep 5
    echo "--- steps after opening"; steps
    xcrun simctl spawn "$UDID" log show --last 40s --style compact \
      --predicate "eventMessage CONTAINS '$ID' AND (process == 'SpringBoard' OR process == 'runningboardd' OR process == 'dasd')" 2>/dev/null \
      | grep -iE "push|remote|notif|background|launch|terminat|exit" | cut -c1-260 | head -40 > "$W/$how-$kind.log"
    echo "--- system"; cat "$W/$how-$kind.log"
  done
done
