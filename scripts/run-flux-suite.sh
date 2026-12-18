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
  if ! bash scripts/run-flux-test.sh --dir "tests/e2e/flux/$group" --timeout 300000 "${extra[@]}"; then
    failed+=("$group")
  fi
done

if [[ ${#failed[@]} -gt 0 ]]; then
  echo "[flux-suite] FAILED groups: ${failed[*]}"
  exit 1
fi
echo "[flux-suite] all groups passed"
