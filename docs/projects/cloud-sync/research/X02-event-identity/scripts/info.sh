#!/usr/bin/env bash
r=$1; p=$2
n=$(gh api -i "repos/$r/commits?per_page=1${p:+&path=$p}" 2>/dev/null | tr -d '\r' | sed -n 's/.*[?&]page=\([0-9]*\)>; rel="last".*/\1/p' | head -1)
s=$(gh api repos/$r --jq '"\(.size)KB pushed=\(.pushed_at[0:10]) created=\(.created_at[0:10]) \(.description)"')
echo "$r $p commits=${n:-1} $s"
