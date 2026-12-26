# One start by a message without a window, then why the app ended. Part of run.sh.
begin "first launch"; open_app; sleep 15; away; stop system; clear_steps
$S spawn "$UDID" log stream --style compact --level debug --predicate "processImagePath CONTAINS '$(basename "$APP" .app)'" > /tmp/stream.log 2>&1 &
sleep 3
begin "start without a window"; wake
for _ in 1 2 3 4 5 6; do sleep 2; echo "  pid '$(pid)'"; done; steps
for _ in $(seq 30); do ls ~/Library/Logs/DiagnosticReports/*imeCal*.ips > /dev/null 2>&1 && break; sleep 5; done; sleep 3
begin "crash reports"; ls ~/Library/Logs/DiagnosticReports
for f in ~/Library/Logs/DiagnosticReports/*.ips; do case "$f" in *imeCal*) python3 "$HERE/crash.py" "$f" ;; esac; done
cp ~/Library/Logs/DiagnosticReports/*.ips "$OUT/" 2>/dev/null
begin "with a debugger"
NAME="$(basename "$APP" .app)"
xcrun lldb -b -o "process attach --name $NAME --waitfor" -o "continue" \
  -o "bt 60" -o "thread list" -o "image list -b" -k "bt 60" -k "thread list" -k "quit 1" > /tmp/lldb.log 2>&1 &
D=$!; sleep 12; wake
for _ in $(seq 24); do kill -0 "$D" 2>/dev/null || break; sleep 5; done; kill "$D" 2>/dev/null
grep -v "^\[ *[0-9]*\]" /tmp/lldb.log | cut -c1-300 | head -150
cp /tmp/lldb.log /tmp/stream.log "$OUT/"; true
