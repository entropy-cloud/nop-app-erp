#!/usr/bin/env bash
# Run each given flux spec against a freshly restarted backend.
# Use for triage: a spec that passes here but fails in a shared-DB batch is
# cross-spec pollution, not a spec defect.
#
# Usage: scripts/run-flux-isolated.sh <spec.flux-spec.ts> [...]
#        scripts/run-flux-isolated.sh --file <spec-list.txt>
set -uo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"

specs=()
if [[ "${1:-}" == "--file" ]]; then
  while IFS= read -r line; do
    [[ -n "$line" ]] && specs+=("$line")
  done < "$2"
else
  specs=("$@")
fi

failed=()
for spec in "${specs[@]}"; do
  echo "[isolated] == $spec"
  bash scripts/start-e2e-server.sh restart >/dev/null 2>&1 || {
    echo "[isolated] backend restart failed for $spec" >&2
    failed+=("$spec")
    continue
  }
  node _tmp/flux-test-support/META-INF/resources/test-support/flux-test-server/cli.js daemon stop >/dev/null 2>&1 || true
  if ! bash scripts/run-flux-test.sh --spec "$spec" --timeout 300000; then
    failed+=("$spec")
  fi
done

if [[ ${#failed[@]} -gt 0 ]]; then
  echo "[isolated] FAILED: ${failed[*]}"
  exit 1
fi
echo "[isolated] all specs passed in isolation"
