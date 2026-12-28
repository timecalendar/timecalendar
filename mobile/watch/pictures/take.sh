#!/usr/bin/env bash
# Takes the pictures of scenes.mjs and faces.mjs in one simulator, on a Mac, and checks that they
# show the app.
#   take.sh <watch udid> <bundle id> <folder of the pictures> [names that contain this]
# The bash of macOS (3.2) goes on after a `[[ ]]` that is false: `|| exit 1` stops it.
set -euo pipefail

watch="$1" id="$2" screens="$3" only="${4:-}"
here="$(dirname "$0")"
documents="$(mktemp -d)"
mkdir -p "$screens"

shoot() {
  xcrun simctl io "$watch" screenshot "$1" > /dev/null 2>&1 < /dev/null
}

# still <name>: a picture that is equal to the next one. The icon that turns before the app never is.
still() {
  local again="$documents/again.png" try
  sleep 2
  shoot "$screens/$1.png" || return 1
  for try in 1 2 3 4 5 6; do
    sleep 1
    shoot "$again" || return 1
    if cmp -s "$screens/$1.png" "$again"; then return 0; fi
    mv "$again" "$screens/$1.png"
  done
  return 1
}

# A scene of the watch face goes in this file, and the app draws the next one without a new start.
# `showing` is the region of the app that reads it.
face="$documents/face" showing=""

# show <drawn> <region> <variables of the scene>: true when the app says that its screen is there.
show() {
  local drawn="$1" region="$2" second
  shift 2
  rm -f "$drawn"
  set -- "PICTURE_DRAWN=$drawn" "$@"
  if [[ "$drawn" == *-face-* ]]; then
    printf '%s\n' "$@" > "$face.new"
    mv "$face.new" "$face"
    set -- "FACE_SCENE=$face"
  else
    showing=""
  fi
  # `simctl` gives the app each variable that begins with SIMCTL_CHILD_.
  [[ "$showing" == "$region" ]] || env "${@/#/SIMCTL_CHILD_}" \
    xcrun simctl launch --terminate-running-process "$watch" "$id" \
    -AppleLanguages "(${region%_*})" -AppleLocale "$region" > /dev/null < /dev/null || return 1
  # A slow simulator shows the face, then a turning icon, before the app.
  for ((second = 0; second < 60; second++)); do
    [[ ! -e "$drawn" ]] || return 0
    sleep 1
  done
  return 1
}

# Not in `< <(node ...)`, where its error is lost.
node "$here/scenes.mjs" "$documents" > "$documents/scenes"
node "$here/faces.mjs" "$documents" >> "$documents/scenes"
: > "$documents/names"

while IFS=$'\t' read -r -a scene; do
  name="${scene[0]}" taken=""
  drawn="$documents/$name.drawn"
  [[ "$name" == *"$only"* ]] || continue
  echo "$name" >> "$documents/names"
  # A busy simulator refuses a launch now and then, or accepts it and never shows the app.
  for attempt in 1 2 3; do
    # FacePicture.swift removes its file when the watch goes back to its clock face meanwhile.
    if show "$drawn" "${scene[@]:1}" && still "$name" && [[ -e "$drawn" ]]; then
      taken=yes
      [[ "$name" != *-face-* ]] || showing="${scene[1]}"
      break
    fi
    showing=""
    echo "The app did not show $name (attempt $attempt)"
    sleep 5
  done
  [[ -n "$taken" ]] || exit 1
done < "$documents/scenes"

# Without the app, the watch shows its face.
xcrun simctl terminate "$watch" "$id" < /dev/null
sleep 5
shoot "$screens/face.png"
node "$here/check.mjs" "$screens" "$documents/names" "$screens/face.png"
