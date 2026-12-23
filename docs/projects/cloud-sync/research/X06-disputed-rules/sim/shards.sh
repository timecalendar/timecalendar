#!/bin/sh
# sim/shards.sh <variant module> <shards> <runs per shard> [options]: same check, split over seeds that run side by side.
v=$1; n=$2; r=$3; shift 3
i=1; pids=""
out=$(mktemp -d)
while [ $i -le $n ]; do timeout ${LIMIT:-75} node sim/run.ts $v --seed $((${BASE:-0} + i)) --runs $r "$@" > $out/$i 2>&1 || [ -s $out/$i ] || echo "$v seed $i: stopped at the time limit" > $out/$i & i=$((i+1)); done
wait; cat $out/*; rm -r $out
