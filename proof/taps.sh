# A press on a link (a widget opens the same kind of link) and one on a notification,
# after a start by a message. Part of run.sh.
cat > /tmp/open.yaml <<Y
appId: $ID
---
- extendedWaitUntil: { visible: "Open in .*", timeout: 20000, optional: true }
- tapOn: { text: "Open", optional: true }
- waitForAnimationToEnd: { timeout: 5000 }
Y
cat > /tmp/press.yaml <<Y
appId: $ID
---
- pressKey: home
- swipe: { start: "50%,0%", end: "50%,95%", duration: 600 }
- extendedWaitUntil: { visible: ".*Proof press.*", timeout: 10000 }
- tapOn: { text: ".*Proof press.*" }
- waitForAnimationToEnd: { timeout: 6000 }
Y
flow() {
  local n; for n in 1 2 3; do
    maestro test "/tmp/$1.yaml" > "/tmp/$1.log" 2>&1 && { echo "  $1: pressed"; return; }
    grep -qiE "driver|XCTest|timed out|refused" "/tmp/$1.log" || break
  done
  echo "  $1: FAILED"; tail -15 "/tmp/$1.log" | cut -c1-200; shot "failed-$1"
}
SCHEME="$(plutil -extract CFBundleURLTypes.0.CFBundleURLSchemes.0 raw "$APP/Info.plist")"
begin "first launch"; open_app; sleep 15; shot first
for hold in 1 0; do
  begin "link after a start by a message, window held back: $hold"; away; stop system; clear_steps
  HOLD=$hold wake; sleep 8; steps; $S openurl "$UDID" "$SCHEME://settings"; flow open; sleep 2; steps; shot "link-$hold"; unhold
  begin "notification after a start by a message, window held back: $hold"; away; stop system; clear_steps
  HOLD=$hold wake; sleep 8
  echo '{"aps":{"alert":{"title":"Proof press","body":"text"}},"gcm.message_id":"'$RANDOM'","action":"calendar_digest"}' > /tmp/a.apns
  $S push "$UDID" "$ID" /tmp/a.apns; flow press; sleep 2; steps; shot "notification-$hold"; unhold
done
begin "the same presses without a message before (control)"
away; stop system; $S openurl "$UDID" "$SCHEME://settings"; flow open; sleep 2; shot link-control
away; stop system; $S push "$UDID" "$ID" /tmp/a.apns; flow press; sleep 2; shot notification-control
