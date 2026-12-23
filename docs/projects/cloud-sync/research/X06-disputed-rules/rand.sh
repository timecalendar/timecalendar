#!/bin/bash
# rand.sh <seconds> <runs> "<seeds>" "<CLIENT:WINNER:DELETES:NET> ..." [options]: the same seeds for several designs, all at once
. "$(dirname "$0")/env.sh"; limit=$1 runs=$2 seeds=$3 designs=$4; shift 4
dir=$(mktemp -d /dev/shm/x06-rand.XXXX); trap 'rm -rf $dir' EXIT
for v in $designs; do for s in $seeds; do IFS=: read -r c w d n <<< "$v"; NET=$n CLIENT=$c WINNER=${w:-arrival} DELETES=${d:-win} VARIANT=$v timeout "$limit" node sim/run.ts sim/core.ts --runs "$runs" --seed "$s" "$@" > "$dir/$v-$s" 2>&1 & done; done; wait
for v in $designs; do echo "### $v: $(cat "$dir/$v-"* | grep -c ': ok') of $(ls "$dir" | grep -c "^$v-") seeds clean, $(cat "$dir/$v-"* | grep ': ok' | sed 's/.*ok, \([0-9]*\) scripts.*/\1/' | awk '{n+=$1} END {print n+0}') clean scripts"; for s in $seeds; do grep -q ': ok' "$dir/$v-$s" || cut -c1-${WIDTH:-330} "$dir/$v-$s"; done; done
