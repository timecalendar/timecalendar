#!/usr/bin/env bash
#
# e2e-server.sh — shared, compose-first lifecycle for the e2e server stack
# (NestJS + Postgres + Redis), consumed by every e2e harness in the repo
# (Flutter: app/integration_test/run_e2e.sh; mobile: mobile/e2e/run_e2e.sh).
#
# Docker owns the lifecycle: boot is `docker compose up --wait`, teardown is
# `down`, logs are `compose logs` — no hand-rolled process-group management,
# readiness polling, or log-file juggling. See add-mobile-test-harness design
# D3/D4 for the rationale and the --native seam.
#
# Both modes seed before the server process starts: server components read the
# database during application bootstrap, so the schema must already be
# migrated and seeded when the server boots.
#
# Usage:
#   ci/e2e-server.sh up   [--native [--accounts]]   seed, then boot a healthy stack on port 3005
#   ci/e2e-server.sh down [--native]   stop and remove everything it started
#   ci/e2e-server.sh logs [--native]   print the server's logs
#
# Modes:
#   compose (default)  Docker owns Postgres, Redis, and the server. Builds the
#                      server image from source unless E2E_SERVER_IMAGE is set
#                      (CI points it at the prebuilt `build-server` artifact).
#   --native           For Docker-less hosts (GitHub macOS runners), and for
#                      accounts: the caller
#                      provisions Postgres/Redis; this script seeds, mints the
#                      key, boots the server from source as a backgrounded
#                      pid-tracked process, and waits on /health. Only service
#                      provisioning differs — seed/key/env/port/health are
#                      single-sourced here.
#   --accounts         Native mode only: sign-in with the local login server, which
#                      the caller starts (server/README.md, or
#                      ci/login-server-archive.sh without Docker). The switches are
#                      rows of the test database, which the next `up` empties.
#
# Env:
#   E2E_SERVER_IMAGE   compose mode: prebuilt server image to use (skips build).

set -euo pipefail

# --- Paths -------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SERVER_DIR="$REPO_ROOT/server"
COMPOSE_FILE="$SERVER_DIR/docker-compose.yml"
COMPOSE_E2E_FILE="$SERVER_DIR/docker-compose.e2e.yml"
SERVICE_ACCOUNT_KEY="$SERVER_DIR/config/serviceAccountKey.json"

# --- Config ------------------------------------------------------------------
BACKEND_PORT=3005
# Native-mode artifacts (compose mode keeps all of this inside Docker).
NATIVE_PID_FILE="${TMPDIR:-/tmp}/timecalendar-e2e-server.pid"
NATIVE_LOG_FILE="${TMPDIR:-/tmp}/timecalendar-e2e-server.log"

LOGIN_SERVER=http://localhost:37293
TEST_DATABASE_URL="${DATABASE_URL:-postgres://postgres@localhost:37291/timecalendar_test}"

log()  { echo "[e2e-server] $*"; }
fail() { echo "[e2e-server] ERROR: $*" >&2; exit 1; }

compose() { docker compose -f "$COMPOSE_FILE" -f "$COMPOSE_E2E_FILE" "$@"; }

# --- Shared steps ------------------------------------------------------------
# server/src/config/firebase.ts reads serviceAccountKey.json at import time, so
# the server cannot boot without it; nothing in the e2e path calls Firebase. An
# existing file (e.g. a developer's real key) is left untouched.
ensure_dummy_key() {
  if [ -f "$SERVICE_ACCOUNT_KEY" ]; then
    log "Firebase service-account key already present — leaving it untouched."
  else
    log "generating dummy Firebase service-account key (throwaway RSA key)…"
    "$SCRIPT_DIR/generate-dummy-firebase-key.sh" "$SERVICE_ACCOUNT_KEY"
  fi
}

# Poll /health until it reports healthy. Used in native mode; compose mode lets
# `up --wait` block on the service healthcheck instead.
wait_for_health() {
  local code pid
  log "waiting for GET /health on port ${BACKEND_PORT}…"
  for _ in $(seq 1 60); do
    if [ -f "$NATIVE_PID_FILE" ]; then
      pid="$(cat "$NATIVE_PID_FILE")"
      if ! kill -0 "$pid" 2>/dev/null; then
        [ -f "$NATIVE_LOG_FILE" ] && cat "$NATIVE_LOG_FILE" >&2
        fail "server process exited before becoming ready (see log above)."
      fi
    fi
    code="$(curl -s -o /dev/null -w '%{http_code}' \
      "http://localhost:$BACKEND_PORT/health" || true)"
    if [ "$code" = "200" ]; then
      log "server is healthy."
      return 0
    fi
    sleep 1
  done
  [ -f "$NATIVE_LOG_FILE" ] && cat "$NATIVE_LOG_FILE" >&2
  fail "GET /health did not return 200 within 60s (see log above)."
}

# --- Compose mode ------------------------------------------------------------
up_compose() {
  command -v docker >/dev/null 2>&1 || fail "docker is not installed."
  ensure_dummy_key

  # CI sets E2E_SERVER_IMAGE to the loaded build-server artifact — reuse it
  # as-is. Locally, build from source (layer-cached).
  local build_flag="--build"
  if [ -n "${E2E_SERVER_IMAGE:-}" ]; then
    build_flag=""
    log "using prebuilt server image: $E2E_SERVER_IMAGE"
  fi

  log "bringing up Postgres and Redis (compose up --wait)…"
  compose up --wait postgres redis

  # The export-guide catalogue snapshot taken at bootstrap keeps an empty
  # schema's state for the life of the process. The one-shot runs inside the
  # compose network and inherits DATABASE_URL (…@postgres:5432/…) from the
  # service env.
  log "seeding the timecalendar_test database (db:init)…"
  # shellcheck disable=SC2086  # build_flag is intentionally word-split (may be empty)
  compose run --rm $build_flag server npm run db:init

  # Name `server` explicitly so compose brings up only it and its depends_on
  # (postgres, redis) — not the base file's nginx, which e2e doesn't need (it
  # binds 1443 and needs certs).
  log "starting the server (compose up --wait)…"
  compose up --wait server

  log "stack up — API serving on http://localhost:$BACKEND_PORT"
}

down_compose() {
  command -v docker >/dev/null 2>&1 || fail "docker is not installed."
  log "tearing down the compose stack…"
  compose down
}

logs_compose() {
  compose logs --no-color server
}

# --- Accounts (native mode) --------------------------------------------------
# The local login server names itself localhost for the phone, the browser and the
# server, so the server cannot be in a container.
use_login_server() {
  # The values of server/src/config/environments/development.ts, all public.
  export OIDC_ISSUER="$LOGIN_SERVER/realms/timecalendar" OIDC_AUDIENCE=app
  export OIDC_CLIENTS=app,timecalendar-mobile ACCOUNT_DELETION_CRON="* * * * *"
  export KEYCLOAK_ADMIN_URL="$LOGIN_SERVER" KEYCLOAK_ADMIN_CLIENT_ID=account-deletion
  export KEYCLOAK_ADMIN_CLIENT_SECRET=timecalendar-local-deletion-secret
  log "waiting for the login server…"
  curl --silent --fail --output /dev/null --retry 90 --retry-delay 2 --retry-all-errors \
    "$OIDC_ISSUER" || fail "the login server does not answer on $OIDC_ISSUER"
}

switch_accounts_on() {
  log "switching accounts on in the test database…"
  psql "$TEST_DATABASE_URL" --quiet --set ON_ERROR_STOP=1 --command "
    INSERT INTO feature_flag (key, name, enabled)
    SELECT key, key, true
    FROM unnest(ARRAY['account-sync', 'account-sign-in-phone', 'account-creation']) AS key"
}

# --- Native mode (Docker-less hosts, D4) -------------------------------------
up_native() {
  command -v curl   >/dev/null 2>&1 || fail "curl is not installed."
  ensure_dummy_key
  [ "$ACCOUNTS" -eq 0 ] || use_login_server

  if [ ! -d "$SERVER_DIR/node_modules" ]; then
    log "installing server dependencies (pnpm install --frozen-lockfile)…"
    ( cd "$REPO_ROOT" && pnpm install --frozen-lockfile --filter @timecalendar/timecalendar )
  fi

  # Build dist/ so the server runs as a single `node dist/main` process (same
  # entrypoint as the compose image). macOS has no setsid, and a single process
  # avoids any process-group/tree juggling.
  log "building the server (nest build)…"
  ( cd "$SERVER_DIR" && pnpm run build )

  # NODE_ENV=test → isolated timecalendar_test DB, reaching the Postgres/Redis
  # the caller provisioned on the standard host ports (test-env defaults).
  log "seeding the timecalendar_test database (db:init)…"
  ( cd "$SERVER_DIR" && NODE_ENV=test PORT="$BACKEND_PORT" pnpm run db:init )
  [ "$ACCOUNTS" -eq 0 ] || switch_accounts_on

  log "starting the NestJS backend on port ${BACKEND_PORT}…"
  # The subshell execs into node, so the recorded pid IS the server process —
  # `down` kills it directly (no setsid, no process tree). Under the global
  # virtual store @nestjs/core reaches @nestjs/platform-express only through the
  # NODE_PATH pnpm exec sets (pnpm-workspace.yaml drops that cyclic peer), so
  # read it from pnpm instead of running node under pnpm.
  local node_path
  node_path="$(cd "$SERVER_DIR" && pnpm exec node -p 'process.env.NODE_PATH ?? ""')"
  ( cd "$SERVER_DIR" && exec env NODE_PATH="$node_path" NODE_ENV=test PORT="$BACKEND_PORT" node dist/main ) \
      > "$NATIVE_LOG_FILE" 2>&1 &
  echo "$!" > "$NATIVE_PID_FILE"
  log "backend pid $(cat "$NATIVE_PID_FILE") — log: $NATIVE_LOG_FILE"

  wait_for_health
  log "stack up — API serving on http://localhost:$BACKEND_PORT"
}

down_native() {
  if [ ! -f "$NATIVE_PID_FILE" ]; then
    log "no native pid file ($NATIVE_PID_FILE) — nothing to tear down."
    return 0
  fi
  local pid
  pid="$(cat "$NATIVE_PID_FILE")"
  if kill -0 "$pid" 2>/dev/null; then
    log "stopping the native backend (pid $pid)…"
    kill -TERM "$pid" 2>/dev/null || true
    # `wait` only works if pid is a child of this shell (it isn't across
    # separate up/down invocations) — best-effort; the TERM above does the work.
    wait "$pid" 2>/dev/null || true
  fi
  rm -f "$NATIVE_PID_FILE"
}

logs_native() {
  if [ -f "$NATIVE_LOG_FILE" ]; then
    cat "$NATIVE_LOG_FILE"
  else
    log "no native log file at $NATIVE_LOG_FILE."
  fi
}

# --- Argument parsing --------------------------------------------------------
COMMAND="${1:-}"
[ -n "$COMMAND" ] || fail "usage: e2e-server.sh up|down|logs [--native]"
shift

NATIVE=0
ACCOUNTS=0
for arg in "$@"; do
  case "$arg" in
    --native) NATIVE=1 ;;
    --accounts) ACCOUNTS=1 ;;
    *) fail "unknown argument: $arg" ;;
  esac
done
[ "$ACCOUNTS" -eq 0 ] || [ "$NATIVE" -eq 1 ] || fail "--accounts needs --native"

case "$COMMAND" in
  up)   if [ "$NATIVE" -eq 1 ]; then up_native;   else up_compose;   fi ;;
  down) if [ "$NATIVE" -eq 1 ]; then down_native; else down_compose; fi ;;
  logs) if [ "$NATIVE" -eq 1 ]; then logs_native; else logs_compose; fi ;;
  *)    fail "unknown command: $COMMAND (expected up|down|logs)" ;;
esac
