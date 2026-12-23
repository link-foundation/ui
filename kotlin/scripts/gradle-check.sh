#!/usr/bin/env bash
# Plugin repositories can intermittently fail before Gradle starts any tasks.
set -euo pipefail

# Show individual warnings in CI. Enable repository details and stack traces only on demand.
if [[ "${GRADLE_RESOLUTION_VERBOSE:-0}" == 1 ]]; then
  set -- --info "$@"
fi
if [[ "${GRADLE_DEPRECATION_TRACE:-0}" == 1 ]]; then
  set -- -Dorg.gradle.deprecation.trace=true "$@"
fi
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for attempt in 1 2 3; do
  if ./gradlew --no-daemon --console=plain --warning-mode all "$@" 2>&1 | tee "$log"; then
    exit 0
  else
    status=$?
  fi
  if (( attempt == 3 )) || ! grep -q '^- Plugin Repositories (could not resolve plugin artifact ' "$log"; then
    exit "$status"
  fi
  echo "::warning::Gradle plugin lookup failed on attempt $attempt. Retrying in $((attempt * 10)) seconds."
  sleep "$((attempt * 10))"
done
