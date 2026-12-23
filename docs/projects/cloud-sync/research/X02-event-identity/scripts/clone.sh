#!/usr/bin/env bash
cd /tmp/cloud-sync-spikes/event-identity/data
timeout 80 git clone -q --no-checkout "https://github.com/$1" "$2" 2>&1 | tail -1; test -d "$2" || { echo "$2 failed"; exit 0; }
echo "== $2 ($1) $(git -C $2 rev-list --count HEAD) commits $(git -C $2 log --format=%ad --date=short | sed -n '$p;1p' | tr '\n' ' ')
$(git -C $2 ls-tree -r --name-only HEAD | grep -iE '\.(ics|ical)$' | head -3 | while read -r f; do echo "   $f"; git -C $2 show "HEAD:$f" | tr -d '\r' | grep -m4 -E '^(PRODID|UID)' | cut -c1-110; done)"
