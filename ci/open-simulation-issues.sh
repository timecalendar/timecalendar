#!/usr/bin/env bash
# Opens one issue for each file of the folder $1, which names a broken rule. While
# an issue with the same title is open, it opens no other one. $2 begins the title.
#
#   GH_TOKEN=... GH_REPO=... RUN_URL=... ci/open-simulation-issues.sh folder "Sync simulation"
set -euo pipefail

folder=$1
name=$2
mkdir -p "$folder"
cd "$folder"
if ! ls ./*.md > /dev/null 2>&1; then
  echo "The simulation stopped before it could write a failure: see the run." > "it did not run.md"
fi
for file in *.md; do
  title="$name: ${file%.md}"
  same=$(gh issue list --state open --limit 200 --search "in:title \"$title\"" \
    --json number,title | TITLE="$title" jq '[.[] | select(.title == env.TITLE)] | length')
  if [ "$same" != 0 ]; then
    echo "Already open: $title"
    continue
  fi
  { head -c 60000 "$file"; printf '\nThe run: %s\n' "$RUN_URL"; } > body.txt
  gh issue create --title "$title" --body-file body.txt
done
