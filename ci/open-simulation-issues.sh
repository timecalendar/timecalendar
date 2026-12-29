#!/usr/bin/env bash
# Reports each file of the folder $1, which names a broken rule. When an issue of
# this workflow with the same title is open, the file is a comment on it: no script
# is lost because somebody has not read the last one yet. Otherwise it opens an
# issue. An issue that somebody else wrote is left alone. $2 begins the title, and
# $3 is how the job ended: a step can fail without a file.
#
#   GH_TOKEN=... GH_REPO=... RUN_URL=... ci/open-simulation-issues.sh folder "Sync simulation" success
set -euo pipefail

folder=$1
name=$2
status=$3
mkdir -p "$folder"
cd "$folder"
if [ "$status" != success ]; then
  echo "The job ended with \"$status\": a step failed, or had no time to end. The run says which one." > "a step failed.md"
fi
shopt -s nullglob
missed=0
for file in *.md; do
  rule=${file%.md}
  title="$name: $rule"
  { cat "$file"; printf '\nThe run: %s\n' "$RUN_URL"; } > body.txt
  { printf '## %s\n\n' "$title"; cat body.txt; } >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  # A refused call must not hide the next rules.
  if ! found=$(gh issue list --app github-actions --state open --limit 200 --search "in:title \"$title\"" --json number,title); then
    missed=1
    continue
  fi
  number=$(TITLE="$title" jq -r '[.[] | select(.title == env.TITLE)][0].number // empty' <<< "$found")
  if [ -n "$number" ]; then
    gh issue comment "$number" --body-file body.txt || missed=1
  else
    gh issue create --title "$title" --body-file body.txt || missed=1
  fi
done
exit "$missed"
