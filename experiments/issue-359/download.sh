#!/usr/bin/env bash
# Run from the repository root. Keep original job output under ignored ci-logs/.
set -euo pipefail
directory=dev/log/issues/359/pulls/360/ci-logs/${REVISION:-}
mkdir -p "$directory"/{zips,logs,annotations}
cd "$directory"
repo=link-foundation/ui
for run in "$@"; do
  echo "Collecting $run"
  if [[ ! -s logs/$run.json ]] || [[ $(jq -r '.conclusion // ""' "logs/$run.json") == "" ]]; then
    gh run view "$run" --repo "$repo" --json workflowName,createdAt,updatedAt,conclusion,jobs,attempt,headSha > "logs/$run.tmp"
    mv "logs/$run.tmp" "logs/$run.json"
  fi
  if [[ -z $(jq -r '.conclusion // ""' "logs/$run.json") ]]; then
    echo "$run still running"
    continue
  fi
  if [[ ! -s zips/$run.zip ]]; then
    gh api "repos/$repo/actions/runs/$run/logs" > "zips/$run.tmp"
    mv "zips/$run.tmp" "zips/$run.zip"
  fi
  for id in $(jq -r '.jobs[]|select(.conclusion!="skipped" and .conclusion!="success")|.databaseId' "logs/$run.json"); do
    gh api "repos/$repo/check-runs/$id/annotations" --paginate --slurp | jq 'add' > "annotations/$id.json"
  done
done
