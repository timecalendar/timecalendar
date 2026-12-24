#!/bin/bash
set -e

# Writes the client of the old app only. `-t dart` still says so.
if [ "$*" != "" ] && [ "$*" != "-t dart" ] && [ "$*" != "-tdart" ]; then
  echo "This script writes openapi/dart only, and does not know: $*" >&2
  echo "For the clients of the website and the phone app: pnpm generate:api-clients" >&2
  exit 2
fi

set -o xtrace
API_URL="${API_URL:-http://localhost:3005/api-json}"

rm -rf ./dart
JAVA_OPTS='-DapiTests=false -DmodelTests=false -DapiDocs=false' ./scripts/openapi-generator-cli.sh generate \
  -i $API_URL \
  -g dart-dio \
  -o ./dart/ \
  -c ./dart.yaml \
  --enable-post-process-file
cd dart
flutter pub get
flutter pub run build_runner build
cd ..
cd scripts
pnpm install
pnpm run dart
cd ..
dart format dart
