#!/usr/bin/env bash
# Puts another JavaScript bundle in the release APK and signs it with the debug key.
set -euo pipefail
HBC="$1" APK="$2" OUT="$3" KEY="$4"
TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
W="$(mktemp -d)"; mkdir "$W/assets"
cp "$HBC" "$W/assets/index.android.bundle"; cp "$APK" "$W/app.apk"
cd "$W"
zip -q -d app.apk assets/index.android.bundle
zip -q -0 app.apk assets/index.android.bundle
"$TOOLS/zipalign" -p 4 app.apk "$OUT"
"$TOOLS/apksigner" sign --ks "$KEY" --ks-pass pass:android --v4-signing-enabled false "$OUT"
