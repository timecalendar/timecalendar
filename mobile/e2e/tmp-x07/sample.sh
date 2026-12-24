#!/usr/bin/env bash
# Every 2 s: memory, load and the resident memory of the big processes, in MB.
out="$1"
echo "time,used_mb,available_mb,swap_mb,load1,emulators_mb,java_mb,node_mb,docker_postgres_redis_mb" > "$out"
rss() { ps -eo rss=,args= | awk -v p="$1" '$0 ~ p && $0 !~ /awk/ {s+=$1} END {printf "%d", s/1024}'; }
while true; do
  read -r used available swap < <(free -m | awk '/^Mem/ {u=$2-$7; a=$7} /^Swap/ {s=$3} END {print u, a, s}')
  echo "$(date +%H:%M:%S),$used,$available,$swap,$(cut -d' ' -f1 /proc/loadavg),$(rss qemu-system),$(rss 'java|jre'),$(rss 'node ')",$(rss 'postgres|redis-server') >> "$out"
  sleep 2
done
