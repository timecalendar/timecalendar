#!/usr/bin/env bash
gh search code "$1" --limit 60 --json repository,path 2>/dev/null | python3 -c "import sys,json
try:
  for r in json.load(sys.stdin): print(sys.argv[1],'|',r['repository']['nameWithOwner'], r['path'])
except Exception as e: print(sys.argv[1],'ERR')" "$1"
