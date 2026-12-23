#!/usr/bin/env bash
t=$(gh api -H "Accept: application/vnd.github.raw" "repos/$1/contents/$2" 2>/dev/null | tr -d '\r')
echo "== $1 $2 events=$(grep -c '^BEGIN:VEVENT' <<<"$t") uids=$(grep '^UID' <<<"$t" | sort -u | wc -l)"
grep -m1 '^PRODID' <<<"$t" | cut -c1-120; grep '^UID' <<<"$t" | sed -n '1,3p' | cut -c1-130; grep -m1 -A12 '^BEGIN:VEVENT' <<<"$t" | grep -E '^(DTSTAMP|LAST-MOD|CREATED|SEQUENCE|CATEG|STATUS)' | head -4
