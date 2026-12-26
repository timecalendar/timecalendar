# One start by a message without a window, then why the app ended. Part of run.sh.
begin "first launch"; open_app; sleep 15; away; stop system; clear_steps
$S spawn "$UDID" log stream --style compact --level debug --predicate "processImagePath CONTAINS '$(basename "$APP" .app)'" > /tmp/stream.log 2>&1 &
sleep 3
begin "start without a window"; wake
for _ in 1 2 3 4 5 6; do sleep 2; echo "  pid '$(pid)'"; done; steps
sleep 15
begin "crash reports"; ls ~/Library/Logs/DiagnosticReports
for f in ~/Library/Logs/DiagnosticReports/*.ips; do case "$f" in *imeCal*) python3 "$HERE/crash.py" "$f" ;; esac; done
begin "log of the app"
grep -iE "error|fault|exception|fatal|proof|react|expo|assert|javascript| E | F " /tmp/stream.log | cut -c1-330 | tail -120
cp /tmp/stream.log "$OUT/"
