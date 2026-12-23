#!/usr/bin/env bash
n=$(gh api -i -X GET "repos/$1/commits" -f per_page=1 -f path="$2" 2>/dev/null | tr -d '\r' | sed -n 's/.*[?&]page=\([0-9]*\)>; rel="last".*/\1/p' | head -1)
printf '%s\t%s\t%s\n' "${n:-1}" "$1" "$2"
