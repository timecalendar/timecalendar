#!/bin/bash
# win.sh <seconds> <histories> <first seed> "<client> ..." "<profile> ..." [rules]: winner rules, all profiles at once
. "$(dirname "$0")/env.sh"; dir=$(mktemp -d /dev/shm/x06-win.XXXX); trap 'rm -rf $dir' EXIT
for c in $4; do for p in $5; do CLIENT=$c timeout "$1" node sim/winners.ts "$p" "$2" "$3" ${6:+"$6"} > "$dir/$c-$p" 2>&1 & done; done; wait
for c in $4; do for p in $5; do sed "s/^/$c | /" "$dir/$c-$p"; [ -s "$dir/$c-$p" ] || echo "$c | $p | stopped at the time limit"; done; done
