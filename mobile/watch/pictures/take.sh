#!/usr/bin/env bash
# Takes the pictures of scenes.mjs in one simulator, on a Mac.
#   take.sh <watch udid> <bundle id> <folder of the pictures> [names that contain this]
set -euo pipefail

watch="$1" id="$2" screens="$3" only="${4:-}"
documents="$(mktemp -d)"
mkdir -p "$screens"

shoot() {
  xcrun simctl io "$watch" screenshot "$1" > /dev/null 2>&1 < /dev/null
}

while IFS=$'\t' read -r -a scene; do
  name="${scene[0]}" region="${scene[1]}"
  [[ "$name" == *"$only"* ]] || continue
  drawn="$documents/$name.drawn"
  variables=("${scene[@]:2}" "PICTURE_DRAWN=$drawn")
  # A busy simulator refuses a launch now and then, or accepts it and never shows the app.
  for attempt in 1 2 3; do
    # `simctl` gives the app each variable that begins with SIMCTL_CHILD_.
    if env "${variables[@]/#/SIMCTL_CHILD_}" \
      xcrun simctl launch --terminate-running-process "$watch" "$id" \
      -AppleLanguages "(${region%_*})" -AppleLocale "$region" > /dev/null < /dev/null; then
      # A slow simulator shows the face, then a turning icon, before the app.
      for ((second = 0; second < 60; second++)); do
        [[ ! -e "$drawn" ]] || break 2
        sleep 1
      done
    fi
    echo "The app did not show $name (attempt $attempt)"
    sleep 5
  done
  # Without `exit`, the bash of macOS (3.2) goes on after a `[[ ]]` that is false.
  [[ -e "$drawn" ]] || exit 1
  sleep 2
  # Two equal pictures: nothing moves any more.
  shoot "$screens/$name.png"
  for attempt in 1 2 3 4 5 6; do
    sleep 1
    shoot "$documents/again.png"
    if cmp -s "$screens/$name.png" "$documents/again.png"; then break; fi
    mv "$documents/again.png" "$screens/$name.png"
  done
done < <(node "$(dirname "$0")/scenes.mjs" "$documents")
