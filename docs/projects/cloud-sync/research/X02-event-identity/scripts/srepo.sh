#!/usr/bin/env bash
gh search repos "$1" --limit 25 --json fullName,description,pushedAt,size | python3 -c "import sys,json
for r in json.load(sys.stdin): print(sys.argv[1],'|',r['fullName'],r['size'],r['pushedAt'][:10],(r['description'] or '')[:110])" "$1"
