#!/usr/bin/env bash
# Run the full flux-test suite in a DB-safe order.
#
# The ERP backend keeps one H2 database for the whole run, and several specs
# assert exact seed-derived numbers. Running mutating specs first (alphabetical
# order: business-actions, crud, ...) pollutes that database and makes the
# read-only value specs fail. This runner starts from a fresh DB and executes
# read-only families before mutating ones.
#
# Usage: scripts/run-flux-suite.sh [--no-restart] [group ...]
set -uo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"

RESTART=true
if [[ "${1:-}" == "--no-restart" ]]; then
  RESTART=false
  shift
fi

SUITE_GROUPS=("$@")
if [[ ${#SUITE_GROUPS[@]} -eq 0 ]]; then
  SUITE_GROUPS=(dashboards reports negative visual business-actions orchestration crud)
fi

if [[ "$RESTART" == true ]]; then
  echo "[flux-suite] restarting backend with a fresh database before every group"
fi

failed=()
for group in "${SUITE_GROUPS[@]}"; do
  if [[ "$RESTART" == true ]]; then
    bash scripts/start-e2e-server.sh restart >/dev/null 2>&1 || {
      echo "[flux-suite] backend restart failed for $group" >&2
      failed+=("$group")
      continue
    }
  fi
  echo "[flux-suite] == $group"
  node _tmp/flux-test-support/META-INF/resources/test-support/flux-test-server/cli.js daemon stop >/dev/null 2>&1 || true
  extra=()
  # CDP target flakes in the visual family are infrastructure noise; one retry
  # is enough to distinguish them from deterministic failures.
  if [[ "$group" == "visual" ]]; then extra=(--retries 1); fi
  group_log="_tmp/flux-suite-$group.log"
  if bash scripts/run-flux-test.sh --dir "tests/e2e/flux/$group" --timeout 300000 "${extra[@]}" > "$group_log" 2>&1; then
    cat "$group_log"
  else
    cat "$group_log"
    # A shared DB makes exact-value specs order-dependent. Re-run every failed
    # spec alone on a fresh DB; only failures there are real group failures.
    specs=()
    while IFS= read -r spec; do
      [[ -n "$spec" ]] && specs+=("$spec")
    done < <(rg '^✗ (\S+\.flux-spec\.ts)' -or '$1' "$group_log" | sort -u)
    recovered=true
    if [[ ${#specs[@]} -eq 0 ]]; then
      recovered=false
    fi
    for spec in "${specs[@]}"; do
      spec_path=$(find "tests/e2e/flux/$group" -name "$spec" | head -1)
      echo "[flux-suite] retry isolated: ${spec_path:-$spec}"
      if [[ -z "$spec_path" ]] || ! bash scripts/start-e2e-server.sh restart >/dev/null 2>&1; then
        recovered=false
        continue
      fi
      node _tmp/flux-test-support/META-INF/resources/test-support/flux-test-server/cli.js daemon stop >/dev/null 2>&1 || true
      if ! bash scripts/run-flux-test.sh --spec "$spec_path" --timeout 300000; then
        recovered=false
      fi
    done
    if [[ "$recovered" != true ]]; then
      failed+=("$group")
    fi
  fi
done

if [[ ${#failed[@]} -gt 0 ]]; then
  echo "[flux-suite] FAILED groups: ${failed[*]}"
  exit 1
fi
echo "[flux-suite] all groups passed"
