#!/usr/bin/env bash
# Generates javascript/src, the API client of the website, from openapi.json.
# It needs Docker. The generator is pinned: another version writes other files.
set -euo pipefail
cd "$(dirname "$0")"

GENERATOR=openapitools/openapi-generator-cli:v7.15.0@sha256:509f01c3c7eee9d1ad286506a7b6aa4624a95b410be9a238a306d209e900621f

# The generator does not remove the pages of what left openapi.json.
rm -rf javascript/src/docs

docker run --rm --user "$(id -u):$(id -g)" -v "$PWD":/openapi "$GENERATOR" generate \
  -i /openapi/openapi.json \
  -g typescript-axios \
  -o /openapi/javascript/src

# schoolControllerFindSchools becomes findSchools. Names of types keep theirs.
perl -pi -e 's/\b[a-zA-Z0-9]+Controller([A-Z])(?![a-zA-Z0-9]*Enum\b)/\l$1/' javascript/src/api.ts
