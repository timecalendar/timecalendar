#!/usr/bin/env bash
# Opens one issue for each file of the folder $1, which names a broken rule. While
# an issue of this workflow with the same title is open, it opens no other one: a
# title that somebody else wrote stops nothing. $2 begins the title.
#
#   GH_TOKEN=... GH_REPO=... RUN_URL=... ci/open-simulation-issues.sh folder "Sync simulation"
set -euo pipefail

folder=$1
name=$2
mkdir -p "$folder"
cd "$folder"
if ! ls ./*.md > /dev/null 2>&1; then
  echo "A step failed without a script: see the run." > "a step failed.md"
fi
for file in *.md; do
  title="$name: ${file%.md}"
  same=$(gh issue list --app github-actions --state open --limit 200 --search "in:title \"$title\"" \
    --json number,title | TITLE="$title" jq '[.[] | select(.title == env.TITLE)] | length')
  if [ "$same" != 0 ]; then
    echo "Already open: $title"
    continue
  fi
  { cat "$file"; printf '\nThe run: %s\n' "$RUN_URL"; } > body.txt
  gh issue create --title "$title" --body-file body.txt
done
