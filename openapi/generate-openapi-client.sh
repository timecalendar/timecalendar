#!/bin/bash
set -o xtrace
set -e
API_URL="${API_URL:-http://localhost:3005/api-json}"

# The clients of the website and the phone app have their own command: README.md.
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
