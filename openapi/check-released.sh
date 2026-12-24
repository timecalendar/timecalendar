#!/usr/bin/env bash
# Fails when openapi.json breaks a client of the released API. See
# released/README.md.
set -euo pipefail
cd "$(dirname "$0")"

OASDIFF=tufin/oasdiff:v1.46.0@sha256:67581554d27e2ea46d16723da327be473d4d5480541f57dabb91fee8a7ae06cf

docker run --rm -v "$PWD":/openapi:ro -w /openapi "$OASDIFF" breaking \
  released/openapi.json openapi.json \
  --severity-levels released/severity-levels.txt \
  --err-ignore released/accepted-breaks.txt \
  --fail-on ERR || {
  echo "::error::openapi/openapi.json breaks installed apps: see the list above. Keep the old form, or accept a wanted break in openapi/released/accepted-breaks.txt" >&2
  exit 1
}
