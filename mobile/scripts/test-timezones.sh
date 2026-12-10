#!/usr/bin/env bash
# Runs the time-sensitive suites (scripts/timezone-tests.js) once per zone of
# the CI time-zone job (testing.md → Time zones). Every zone runs even after a
# failure, so one run reports each failing zone. Extra arguments go to Jest.
set -euo pipefail

mapfile -t suites < <(node ./scripts/timezone-tests.js)

failed=()
for zone in Pacific/Kiritimati Pacific/Pago_Pago America/St_Johns; do
  echo "== TZ=$zone"
  TZ="$zone" pnpm exec jest --ci "$@" --runTestsByPath "${suites[@]}" ||
    failed+=("$zone")
done

if ((${#failed[@]} > 0)); then
  echo "Failed in: ${failed[*]}" >&2
  exit 1
fi
