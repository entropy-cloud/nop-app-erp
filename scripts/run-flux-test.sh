#!/usr/bin/env bash
# Run flux-test specs against the nop-app-erp backend.
#
# nop-app-erp has NO nop-entropy source tree — everything comes from Maven
# artifacts (JARs in the local m2 repository):
#   - nop-flux-debugger       : debugger kernel static assets (runtime-gated)
#   - nop-flux-test-support   : flux-test CLI bundle + prebuilt driver IIFE
#
# The script extracts the test-support tree from the JAR into _tmp (gitignored)
# and invokes the CLI directly with --driver-bundle (prebuilt IIFE, zero driver
# esbuild; specs are still bundled per run). esbuild is resolved from this
# project's node_modules by the CLI's lazy loader.
#
# Usage:
#   scripts/run-flux-test.sh --spec tests/e2e/flux/x.flux-spec.ts [extra args]
#   scripts/run-flux-test.sh --dir tests/e2e/flux [extra args]
# Env:
#   BASE_URL                 backend (default http://127.0.0.1:8011)
#   FLUX_TEST_SUPPORT_JAR    override the test-support JAR path
#   FLUX_TEST_SUPPORT_DIR    override the extracted test-support dir
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
BASE_URL="${BASE_URL:-http://127.0.0.1:8011}"
JAR="${FLUX_TEST_SUPPORT_JAR:-$HOME/.m2/repository/io/github/entropy-cloud/nop-flux-test-support/2.0.0-SNAPSHOT/nop-flux-test-support-2.0.0-SNAPSHOT.jar}"
EXTRACT_DIR="${FLUX_TEST_SUPPORT_DIR:-$REPO/_tmp/flux-test-support}"
TEST_SUPPORT_DIR="$EXTRACT_DIR/META-INF/resources/test-support"
CLI="$TEST_SUPPORT_DIR/flux-test-server/cli.js"
DRIVER_BUNDLE="$TEST_SUPPORT_DIR/flux-test-driver.iife.js"

if [[ ! -f "$JAR" ]]; then
  echo "nop-flux-test-support JAR missing at $JAR" >&2
  echo "install nop-entropy frontend-support modules (nop-flux-test-support) first" >&2
  exit 1
fi

# (re)extract when the JAR is newer than the extracted CLI
if [[ ! -f "$CLI" || "$JAR" -nt "$CLI" ]]; then
  rm -rf "$EXTRACT_DIR"
  mkdir -p "$EXTRACT_DIR"
  unzip -q -o "$JAR" 'META-INF/resources/test-support/*' -d "$EXTRACT_DIR"
fi

if [[ ! -f "$DRIVER_BUNDLE" ]]; then
  echo "prebuilt driver bundle missing at $DRIVER_BUNDLE" >&2
  echo "the nop-flux-test-support JAR must ship test-support/flux-test-driver.iife.js" >&2
  exit 1
fi

SPEC_ARGS=("$@")
# 业务测试默认 120s/用例（[slow] 多步业务操作 > nop-chaos-flux 30s 缺省）；显式传 --timeout 时不覆盖。
HAS_TIMEOUT=0
for a in "${SPEC_ARGS[@]}"; do [[ "$a" == "--timeout" ]] && HAS_TIMEOUT=1; done
if [[ $HAS_TIMEOUT -eq 0 ]]; then SPEC_ARGS=(--timeout 300000 "${SPEC_ARGS[@]}"); fi
# 内核等待上限：runner 现默认注入 __FLUX_DEVTOOLS__（内核快速就绪，等待通常 <1s 即退出）；
# 但对无内核页（内核 JAR 缺失/加载失败），15s 缺省等待是纯浪费 —— ERP 侧默认钳到 500ms。
# 覆盖：FLUX_TEST_WAIT_KERNEL_MS=15000（恢复平台缺省）或显式传 --wait-for-kernel-ms。
KERNEL_WAIT="${FLUX_TEST_WAIT_KERNEL_MS:-500}"
HAS_KERNEL_WAIT=0
for a in "${SPEC_ARGS[@]}"; do [[ "$a" == "--wait-for-kernel-ms" ]] && HAS_KERNEL_WAIT=1; done
if [[ $HAS_KERNEL_WAIT -eq 0 ]]; then SPEC_ARGS=(--wait-for-kernel-ms "$KERNEL_WAIT" "${SPEC_ARGS[@]}"); fi
if [[ ${#SPEC_ARGS[@]} -eq 1 ]]; then
  SPEC_ARGS+=(--dir "$REPO/tests/e2e/flux")
else
  for i in "${!SPEC_ARGS[@]}"; do
    case "${SPEC_ARGS[$i]}" in
      --spec)
        next=$((i + 1))
        [[ -n "${SPEC_ARGS[$next]:-}" ]] && SPEC_ARGS[$next]="$REPO/${SPEC_ARGS[$next]#./}"
        ;;
    esac
  done
fi

cd "$REPO"
exec node "$CLI" --driver-bundle "$DRIVER_BUNDLE" --base-url "$BASE_URL" "${SPEC_ARGS[@]}"
