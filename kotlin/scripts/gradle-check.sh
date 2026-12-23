#!/usr/bin/env bash
# Plugin repositories can intermittently fail before Gradle starts any tasks.
set -euo pipefail

# Show individual warnings in CI. Enable repository details and stack traces only on demand.
if [[ "${GRADLE_RESOLUTION_VERBOSE:-0}" == 1 ]]; then
  set -- --info --stacktrace "$@"
fi
if [[ "${GRADLE_DEPRECATION_TRACE:-0}" == 1 ]]; then
  set -- -Dorg.gradle.deprecation.trace=true "$@"
fi
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for attempt in 1 2 3; do
  # A failed repository can stop Gradle before it tries the next one.
  # Keep the primary endpoint for the first and final attempts.
  flags=(--no-daemon --console=plain --warning-mode all --init-script "$(dirname "$0")/kotlin-plugins.init.gradle.kts")
  if (( attempt == 2 )); then
    flags+=(--init-script "$(dirname "$0")/alternate-central.init.gradle.kts")
  fi
  if ./gradlew "${flags[@]}" "$@" 2>&1 | tee "$log"; then
    exit 0
  else
    status=$?
  fi
  # Local staging and Central upload use this wrapper too. Never repeat a
  # command that reached task execution, even if its output mentions a plugin.
  if (( attempt == 3 )) || grep -q '^> Task ' "$log" || ! grep -q '^- Plugin Repositories (could not resolve plugin artifact ' "$log"; then
    exit "$status"
  fi
  echo "::warning::Gradle plugin lookup failed on attempt $attempt. Retrying in $((attempt * 10)) seconds."
  sleep "$((attempt * 10))"
done
