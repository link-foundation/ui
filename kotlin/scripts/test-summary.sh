#!/bin/sh
# Prints the number of tests each Kotlin target ran, from the JUnit XML
# reports Gradle writes under build/test-results/. CI runs it after the tests
# so the log shows every target really ran the parity cases.
set -eu

# After a failed build, print partial results without reporting an
# additional failure just because Gradle stopped before running tests.
has_report() { [ -f "$1" ]; }
status=0
for target do
  if ! has_report "build/test-results/$target/"*.xml; then
    echo "Missing test results for $target" >&2
    status=1
  fi
done

found=0
for dir in build/test-results/*/; do
  set -- "$dir"*.xml
  [ -f "$1" ] || continue
  found=1
  awk -v target="$(basename "$dir")" '
    match($0, /<testsuite [^>]*>/) {
      suite = substr($0, RSTART, RLENGTH)
      split("tests failures errors skipped", keys, " ")
      for (i = 1; i <= 4; i++) {
        if (match(suite, keys[i] "=\"[0-9]+\"")) {
          total[keys[i]] += substr(suite, RSTART + length(keys[i]) + 2, RLENGTH - length(keys[i]) - 3)
        }
      }
    }
    END {
      printf "%s: %d tests, %d failures, %d errors, %d skipped\n",
        target, total["tests"], total["failures"], total["errors"], total["skipped"]
      if (total["tests"] <= total["skipped"] || total["failures"] || total["errors"]) exit 1
    }' "$@" || status=1
done
if [ "${TEST_JOB_STATUS:-}" = failure ]; then
  exit 0
fi
if [ "$found" = 0 ]; then
  echo "No test results under build/test-results" >&2
  exit 1
fi
exit "$status"
