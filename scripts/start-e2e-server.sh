#!/usr/bin/env bash
# E2E server lifecycle.
#
# Startup strategy: use nop-ib's dev launcher (ib-run-dev, Quarkus fast-jar)
# when it is available; otherwise fall back to the traditional `java -jar`
# runner.jar packaging. Both paths apply the same JVM system properties from
# scripts/e2e-jvm-args.txt and reset the H2 database (seed loading is not
# idempotent).
#
# Usage:
#   scripts/start-e2e-server.sh start|stop|restart|status
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"

MODULE="app-erp-all"
PORT="${PLAYWRIGHT_PORT:-8011}"
JAR="$REPO/app-erp-all/target/app-erp-all-1.0-SNAPSHOT-runner.jar"
FAST_JAR="$REPO/app-erp-all/target/quarkus-app/quarkus-run.jar"
IBRUN_DEV="$HOME/nop-ib/bin/ib-run-dev"
DEV_DIR="$REPO/_tmp/nop-ib/dev/$MODULE"
DEV_CWD="$DEV_DIR/cwd"
ARGS_FILE="$REPO/scripts/e2e-jvm-args.txt"
LOG="$REPO/_tmp/e2e-server.log"

use_nopib() {
  [[ -x "$IBRUN_DEV" ]]
}

jvm_flags() {
  grep -vE '^\s*(#|$)' "$ARGS_FILE" | sed 's/^/-D/' | tr '\n' ' '
}

jvm_options() {
  # ib-run-dev supplies quarkus.profile / quarkus.http.port itself
  grep -vE '^\s*(#|$)' "$ARGS_FILE" | grep -v '^quarkus.profile=' \
    | sed 's/^/-D/' | tr '\n' ' '
}

fresh_db() {
  rm -f "$REPO/db/erp.mv.db" "$REPO/db/erp.trace.db"
  mkdir -p "$DEV_CWD"
  rm -f "$DEV_CWD/db/erp.mv.db" "$DEV_CWD/db/erp.trace.db"
}

wait_ready() {
  for _ in $(seq 1 120); do
    local code
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "http://127.0.0.1:$PORT/" || true)"
    case "$code" in 200|302|401|403) return 0;; esac
    sleep 1
  done
  echo "server did not become ready on $PORT — tail of $LOG:" >&2
  tail -30 "$LOG" >&2 2>/dev/null || true
  return 1
}

# restart = stop + start. `ib-run-dev --stop` can return while the old JVM is
# still shutting down; if start() then runs wait_ready it sees the OLD server
# and returns before the new one binds, producing ERR_CONNECTION_REFUSED in
# the first test after a DB reset. Wait until the port is truly closed first.
wait_down() {
  for _ in $(seq 1 60); do
    local code
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 1 "http://127.0.0.1:$PORT/" || true)"
    case "$code" in 200|302|401|403) sleep 0.5;; *) return 0;; esac
  done
  echo "server did not stop on $PORT" >&2
  return 1
}

start() {
  fresh_db
  mkdir -p "$REPO/_tmp"
  if use_nopib; then
    if [[ ! -f "$FAST_JAR" ]]; then
      echo "nop-ib launcher present but fast-jar missing; building augmentation baseline" >&2
      # Align runtime BOM to the quarkus-maven-plugin version so the generated
      # quarkus-application.dat matches the bundled bootstrap runner; h2 avoids
      # the ambiguous multi-driver (h2 + mysql) datasource inference error.
      mvn -ntp -q -pl "$MODULE" clean package -DskipTests \
        -Dquarkus.package.type=fast-jar -Dquarkus.datasource.db-kind=h2 \
        -Dquarkus.platform.version=4.0.1
    fi
    export JAVA_TOOL_OPTIONS="$(jvm_options)"
    "$IBRUN_DEV" "$MODULE" "" --framework quarkus --profile test --port "$PORT" --start
    wait_ready
    cp "$DEV_DIR/app.log" "$LOG" 2>/dev/null || true
  else
    echo "nop-ib launcher unavailable; falling back to traditional java -jar" >&2
    nohup java $(jvm_flags) -jar "$JAR" > "$LOG" 2>&1 &
    wait_ready
    echo "started (traditional): $MODULE port=$PORT log=$LOG"
  fi
}

stop() {
  if use_nopib; then
    "$IBRUN_DEV" "$MODULE" --stop
  fi
  local pid
  # Only the LISTEN socket owner is the server. A plain `lsof -ti :PORT` also
  # matches the Playwright worker's ESTABLISHED keep-alive connections, so
  # killing it would SIGKILL the test process that invoked this restart.
  pid="$(lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)"
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 20); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.5
    done
    kill -9 "$pid" 2>/dev/null || true
  fi
  wait_down
  echo "stopped $MODULE"
}

status() {
  if use_nopib; then
    "$IBRUN_DEV" "$MODULE" --status
  else
    local pid
    pid="$(lsof -ti :"$PORT" 2>/dev/null || true)"
    [[ -n "$pid" ]] && echo "running: $MODULE pid=$pid" || echo "stopped: $MODULE"
  fi
}

case "${1:-start}" in
  start) start;;
  stop) stop;;
  restart) stop; start;;
  status) status;;
  *) echo "usage: $0 {start|stop|restart|status}" >&2; exit 3;;
esac
