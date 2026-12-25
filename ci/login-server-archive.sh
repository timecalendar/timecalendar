#!/usr/bin/env bash
#
# The local login server without Docker, for the macOS runners: Keycloak from its
# archive, with the version, the options and the realm of
# server/docker-compose.worker.yml. Google, Apple and the mailbox are not there,
# so only the sign-in with a password works.
#
# Usage: login-server-archive.sh DIR
#   Installs Keycloak in DIR and starts it on port 37293. It goes on after the end
#   of this script: ci/e2e-server.sh waits for it, and its log is DIR/keycloak.log.
#   Needs a Java 21 in JAVA_HOME (17 also works, and starts three times slower).

set -euo pipefail

SERVER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../server" && pwd)"
COMPOSE_FILE="$SERVER_DIR/docker-compose.worker.yml"
DIRECTORY="${1:?usage: login-server-archive.sh DIR}"

fail() { echo "[login-server] ERROR: $*" >&2; exit 1; }

version="$(sed -n 's|^ *image: quay.io/keycloak/keycloak:||p' "$COMPOSE_FILE")"
options="$(sed -n 's|^ *command: \(start-dev .*\)|\1|p' "$COMPOSE_FILE")"
[[ "$version" =~ ^[0-9.]+$ ]] || fail "no version of Keycloak in $COMPOSE_FILE: '$version'"
[ -n "$options" ] || fail "no options of Keycloak in $COMPOSE_FILE"

mkdir -p "$DIRECTORY"
curl --fail --silent --show-error --location --retry 3 \
  "https://github.com/keycloak/keycloak/releases/download/$version/keycloak-$version.tar.gz" \
  | tar -xz -C "$DIRECTORY" --strip-components 1
mkdir -p "$DIRECTORY/data/import"
cp "$SERVER_DIR"/keycloak/realm/*.json "$DIRECTORY/data/import/"

export KC_BOOTSTRAP_ADMIN_USERNAME=admin KC_BOOTSTRAP_ADMIN_PASSWORD=admin
export KC_HOSTNAME=http://localhost:37293 KC_HTTP_PORT=37293 STAND_INS_PORT=37295
export JAVA_OPTS_KC_HEAP='-Xms128m -Xmx384m'
# shellcheck disable=SC2086 # The options are several words.
nohup "$DIRECTORY/bin/kc.sh" $options > "$DIRECTORY/keycloak.log" 2>&1 &
echo "[login-server] Keycloak $version starts, log: $DIRECTORY/keycloak.log"
