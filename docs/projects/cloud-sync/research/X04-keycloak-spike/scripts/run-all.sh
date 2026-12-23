#!/usr/bin/env bash
# Every test, in parallel groups. Results go to out/*.txt. The restart test runs alone because it stops the server.
cd "$(dirname "$0")/.." || exit 1; mkdir -p out
group() { for s in "$@"; do (timeout 110 node "scripts/$s.mjs" > "out/$s.log" 2>&1; echo "$s exit $?") & done; wait; }
group 01-offline-idle 02-rotation 03-survival 03a-browser-session 04-linking 04b-idp-link
group 04c-attacker 05-names 06-verify-browser 06b-old-form 06c-link-life 06d-reload-sheet 07-deletion
group 08-prompt 08b-switch-account 09-tokens 11-recommended
group 03b-restart
