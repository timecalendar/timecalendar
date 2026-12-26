# What the account scenarios share. The server must run with `--accounts`:
# ci/e2e-server.sh.

# The local students of server/README.md. One account for each scenario.
ALICE=alice@example.test
BOB=bob@example.test

DATABASE_URL="${E2E_DATABASE_URL:-postgres://postgres@localhost:37291/timecalendar_test}"

ask_database() { PGCONNECT_TIMEOUT=5 psql "$DATABASE_URL" -qAt -v ON_ERROR_STOP=1 -c "$1"; }

# The record of the event itself. The titles hold the time of the run, so this
# finds one event of one account.
account_has() {
  [ "$(ask_database "SELECT count(*) FROM sync_record WHERE kind = 'personalEvent' \
    AND \"deletedAt\" IS NULL AND fields->>'title' = '$1'")" = 1 ]
}

# Goes up with each change of an account.
account_versions() { ask_database "SELECT string_agg(id || ' ' || version, ',' ORDER BY id) FROM account"; }

# A browser where nobody signed in, that opens the login page and nothing else.
# localhost is then this computer: the login server has one address for everybody.
prepare_browser() {
  local device port
  device="$(device_of "$1")"
  for port in 37293 37295; do adb -s "$device" reverse "tcp:$port" "tcp:$port" >/dev/null; done
  adb -s "$device" shell pm clear com.android.chrome >/dev/null
  adb -s "$device" shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS
  adb -s "$device" shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"
  adb -s "$device" shell am set-debug-app --persistent com.android.chrome
}

airplane_mode() {
  adb -s "$(device_of "$1")" shell cmd connectivity airplane-mode "$2"
  log "airplane mode of $1: $2"
}
