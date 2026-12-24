#!/usr/bin/env bash
# Writes openapi/openapi.json from the server, then the client of the website
# (openapi/javascript) and the one of the phone app (mobile/src/api/generated).
#
# Run it from the root of the repository: pnpm generate:api-clients
# It needs Java, and what `pnpm run generate:openapi` of the server needs:
# Postgres, Redis and a Firebase key (openapi/README.md).
# With --from-document it keeps the present openapi.json.
set -euo pipefail

# The version that wrote openapi/javascript. The checksum is the one of Maven Central.
VERSION="7.15.0"
SHA256="4da1a7cdb78c3a43b1eab0648891135e8c3547d2eedba0dd69daf377f865f366"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/timecalendar"
JAR="$CACHE/openapi-generator-cli-$VERSION.jar"

if [ "${1:-}" != "--from-document" ]; then
  pnpm --dir "$ROOT/server" run generate:openapi
fi

is_right_jar() { echo "$SHA256  $JAR" | shasum -a 256 --check --status 2>/dev/null; }

if ! is_right_jar; then
  mkdir -p "$CACHE"
  curl --fail --location --silent --show-error --output "$JAR" \
    "https://repo1.maven.org/maven2/org/openapitools/openapi-generator-cli/$VERSION/openapi-generator-cli-$VERSION.jar"
  is_right_jar || { echo "The generator has another checksum: $JAR" >&2; exit 1; }
fi

# From nothing, so that a type removed from the API leaves the client too.
rm -rf "$ROOT/openapi/javascript/src"
java -jar "$JAR" generate \
  --input-spec "$ROOT/openapi/openapi.json" \
  --generator-name typescript-axios \
  --output "$ROOT/openapi/javascript/src" >/dev/null
pnpm --dir "$ROOT/openapi/javascript" run build

pnpm --dir "$ROOT/mobile" run generate
