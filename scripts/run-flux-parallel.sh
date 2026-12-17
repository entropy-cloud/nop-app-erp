#!/usr/bin/env bash
# Parallel flux-test batch runner: N worker CLI instances (each with its own
# headless Chrome), sharing one backend. Specs are round-robined across workers.
#
# Usage:
#   scripts/run-flux-parallel.sh <workers> <timeoutMs> <spec-file>...
# Env:
#   BASE_URL (default http://127.0.0.1:8011)
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
WORKERS="${1:?workers}"; TIMEOUT="${2:?timeoutMs}"; shift 2
SPECS=("$@")
BASE_URL="${BASE_URL:-http://127.0.0.1:8011}"

TEST_SUPPORT_DIR="$REPO/_tmp/flux-test-support/META-INF/resources/test-support"
CLI="$TEST_SUPPORT_DIR/flux-test-server/cli.js"
DRIVER="$TEST_SUPPORT_DIR/flux-test-driver.iife.js"
OUT="$REPO/_tmp/flux-runs/parallel-$(date +%H%M%S)"
mkdir -p "$OUT"

i=0
for spec in "${SPECS[@]}"; do
  w=$((i % WORKERS))
  echo "$spec" >> "$OUT/worker-$w.list"
  i=$((i+1))
done

for w in $(seq 0 $((WORKERS-1))); do
  if [[ -f "$OUT/worker-$w.list" ]]; then
    (
      # The CLI honors only the first --spec flag, so run one CLI invocation
      # per spec and append to the worker log (exit code of the batch is the
      # last spec's; per-spec results are grepped from the log below).
      while read -r spec; do
        node "$CLI" --driver-bundle "$DRIVER" --base-url "$BASE_URL" --timeout "$TIMEOUT" \
          --spec "$spec" >> "$OUT/worker-$w.log" 2>&1 || true
      done < "$OUT/worker-$w.list"
    ) &
  fi
done
wait

echo "=== parallel batch done ==="
for w in $(seq 0 $((WORKERS-1))); do
  [[ -f "$OUT/worker-$w.log" ]] || continue
  while IFS= read -r line; do
    case "$line" in
      *"[slow] (passed"*|*"passed, "*) [[ "$line" == *"flux-spec"* ]] && echo "PASS $line";;
    esac
    case "$line" in
      *"0 passed"*) echo "FAILW$w $line";;
    esac
  done < "$OUT/worker-$w.log"
done
P=$(cat "$OUT"/worker-*.log | grep -cE "\(passed,"); F=$(cat "$OUT"/worker-*.log | grep -cE "^✗|\(failed,")
echo "SUMMARY passed=$P failed=$F"
