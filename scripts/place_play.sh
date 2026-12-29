#!/bin/bash
# ON THE MAC, with the lease of lease.json. place_play.sh VARIANT SCRIPT[:part,part] ... : the kept app with the JavaScript VARIANT
set -eo pipefail
export PATH="/opt/homebrew/bin:$HOME/.local/bin:$PATH"; W="$HOME/e01-proof"; cd "$W/scripts"; V=$1; shift
LEASE=$(jq -r .lease.id "$W/lease.json"); simlock lease renew "$LEASE" > /dev/null; export SIM; SIM=$(jq -r .device.address "$W/lease.json")
(while sleep 600; do simlock lease renew "$LEASE" > /dev/null || true; done) > /dev/null 2>&1 < /dev/null & RENEW=$!; trap 'kill $RENEW' EXIT
eval "$(jq -r '.environment // {} | to_entries[] | "export \(.key)=\(.value | @sh)"' "$W/lease.json")"
export PHONE=iphone TZ=Europe/Paris; simlock simctl bootstatus "$SIM" -b > /dev/null || true
echo "variant $V, JavaScript $(md5 -q "$W/apps/$V.app/main.jsbundle"), simulator $SIM"; simlock simctl install "$SIM" "$W/apps/$V.app"
for J in "$@"; do S=${J%%:*}; P=${J#*:}; [ "$P" = "$J" ] && P=; export OUT="$W/shots/place-$V"; mkdir -p "$OUT"; python3 -u "$S.py" ${P//,/ } 2>&1 | tee -a "$OUT/result.txt" || true; done
echo "END $V"
