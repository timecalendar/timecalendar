#!/usr/bin/env bash
gh search code "$1" --limit 100 --json repository,path 2>/dev/null | python3 -c "import sys,json
s={}
for r in json.load(sys.stdin): s.setdefault(r['repository']['nameWithOwner'],r['path'])
for k,v in s.items(): print(k+'\t'+v)"
