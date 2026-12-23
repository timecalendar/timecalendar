#!/usr/bin/env bash
# Throwaway stack: Postgres + Keycloak + Mailpit + mock identity provider. 127.0.0.1 only.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
KC_IMAGE="${KC_IMAGE:-quay.io/keycloak/keycloak:26.8.4}"
P=cloud-sync-spike-kc
docker network create $P-net >/dev/null
docker run -d --name $P-db --network $P-net --memory 192m \
  -e POSTGRES_USER=kc -e POSTGRES_PASSWORD=kc -e POSTGRES_DB=kc \
  postgres:17-alpine -c shared_buffers=32MB -c max_connections=60 >/dev/null
docker run -d --name $P-mail --network $P-net --memory 64m -p 127.0.0.1:38125:8025 axllent/mailpit:latest >/dev/null
docker run -d --name $P-idp --network $P-net --memory 96m -p 127.0.0.1:38190:38190 \
  -v "$here/mock-idp.mjs:/mock-idp.mjs:ro" node:24.13.1-alpine node /mock-idp.mjs >/dev/null
for _ in $(seq 60); do docker exec $P-db pg_isready -q -U kc && break; sleep 0.5; done
docker run -d --name $P --network $P-net --memory 900m -p 127.0.0.1:38180:8080 \
  -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin \
  -e KC_DB=postgres -e KC_DB_URL="jdbc:postgresql://$P-db/kc" -e KC_DB_USERNAME=kc -e KC_DB_PASSWORD=kc \
  -e KC_HOSTNAME=http://localhost:38180 -e KC_HOSTNAME_BACKCHANNEL_DYNAMIC=true \
  -e KC_DB_POOL_MAX_SIZE=15 \
  "$KC_IMAGE" start-dev --features=identity-brokering-api:v2 >/dev/null
start=$(date +%s)
until curl -sf -o /dev/null http://localhost:38180/realms/master; do
  sleep 1
  if [ $(( $(date +%s) - start )) -gt 240 ]; then echo "Keycloak did not start"; docker logs --tail 40 $P; exit 1; fi
done
echo "Keycloak up after $(( $(date +%s) - start ))s"
