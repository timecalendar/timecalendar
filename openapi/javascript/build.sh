#!/bin/bash
COMMAND="gsed"
if ! command -v gsed &> /dev/null
then
  COMMAND="sed"
fi
# calendarControllerSync -> sync. A name that starts with a capital is a type: it stays.
$COMMAND -i -r 's/\b[a-z][a-zA-Z0-9]*Controller([A-Z])/\l\1/g' src/api.ts
pnpm install
pnpm run tsc
