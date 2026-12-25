#!/usr/bin/env bash
# TEMPORARY (T56): Postgres, Redis, the local login server and our server with
# accounts switched on, on a CI runner. Removed before the pull request is ready.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose -f server/docker-compose.worker.yml --profile login up -d --quiet-pull
bash ci/generate-dummy-firebase-key.sh server/config/serviceAccountKey.json
for _ in $(seq 60); do pg_isready -q -h localhost -p 37291 -U postgres && break; sleep 1; done
sleep 3

export DATABASE_URL=postgres://postgres@localhost:37291/timecalendar_test
export REDIS_URL=redis://localhost:37292 REDIS_KEY_PREFIX=t56 PORT="${PORT:-3005}"
export SERVICE_ACCOUNT_KEY_PATH=config/serviceAccountKey.json RUN_MIGRATIONS=false
export SYNC_CALENDARS_CRON="" OTEL_ENABLED=false FLIPT_URL="" UNUSED_LOGINS_CRON=""
export KC=http://localhost:37293
export OIDC_ISSUER=$KC/realms/timecalendar OIDC_AUDIENCE=app OIDC_CLIENTS=app,timecalendar-mobile
export ACCOUNT_SWITCHES_DEFAULT=true ACCOUNT_DELETION_CRON="* * * * *"
export KEYCLOAK_ADMIN_URL=$KC KEYCLOAK_ADMIN_CLIENT_ID=account-deletion
# Public, and only for the local login server.
export KEYCLOAK_ADMIN_CLIENT_SECRET=timecalendar-local-deletion-secret

cd server
# `test` adds the calendar of the phone tests.
NODE_ENV=test pnpm run db:init > /tmp/db-init.log 2>&1 || { tail -50 /tmp/db-init.log; exit 1; }
pnpm run build
NODE_PATH="$(pnpm exec node -p 'process.env.NODE_PATH ?? ""')" NODE_ENV=development nohup node dist/main > /tmp/server.log 2>&1 &
server=$!
cd ..

wait_for() {
  for _ in $(seq 120); do curl -fsS -o /dev/null --max-time 3 "$1" 2>/dev/null && return; kill -0 "$server" || break; sleep 1; done
  echo "$1 does not answer" >&2; tail -50 /tmp/server.log >&2; exit 1
}
wait_for http://localhost:3005/health
wait_for "$OIDC_ISSUER/.well-known/openid-configuration"
echo "Ready"
