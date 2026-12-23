#!/bin/bash
# cases.sh <part> <CLIENT:WINNER:DELETES>...: hand-written cases for several designs at the same time
. "$(dirname "$0")/env.sh"; part=$1; shift; dir=$(mktemp -d /dev/shm/x06-cases.XXXX); trap 'rm -rf $dir' EXIT
for v in "$@"; do IFS=: read -r c w d n <<< "$v"; NET=$n CLIENT=$c WINNER=${w:-arrival} DELETES=${d:-win} VARIANT=$v timeout 50 node sim/cases.ts "$part" > "$dir/$v" 2>&1 & done; wait
for v in "$@"; do echo "== $v: $(grep -c '| ok' "$dir/$v") ok of $(grep -c ' | ' "$dir/$v")"; grep -v '| ok$' "$dir/$v" | cut -c1-${WIDTH:-330}; done
