#!/usr/bin/env bash
# Reuse the bounded, redacting job archive and tree comparison from issue 353.
# With no argument compare the pinned template trees. With a revision, archive
# just the corresponding CI logs, in their own subdirectory.
set -euo pipefail
dir=dev/log/issues/359/pulls/360
source_dir="$dir/ci-logs"
args=()
if [[ -n "${1:-}" ]]; then
  source_dir="$source_dir/$1"
  args=("$1")
fi
sed -e "s|^base = .*|base = '46ede9cf023dc6cdf2581d1ef327f48ceb36d264'|" \
  -e "s|^output = .*|output = Path('$dir')|" experiments/issue-353/collect.py |
  python3 - "$source_dir" "${args[@]}"
