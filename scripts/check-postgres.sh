#!/usr/bin/env bash
# QA-27 – nur mit einem vertrauenswürdigen Checkout auf einem isolierten Docker-Host.
set -euo pipefail
tmp=$(mktemp -d)
export COMPOSE_PROJECT_NAME="smartpantry-qa27-$$"
registration=(docker compose -f compose.registration.yaml)
containers=(docker compose -f compose.testcontainers.yaml)
cleanup() {
  "${registration[@]}" down -v
  "${containers[@]}" down -v
  rm -rf "$tmp"
}
trap cleanup EXIT

check_removed() {
  local remaining
  remaining=$(docker ps -aq --filter label=de.smartpantry.test=registration)
  if [[ -n "$remaining" ]]; then
    echo "Markierter PostgreSQL-Testcontainer vorhanden" >&2
    exit 1
  fi
}
expect_failure() {
  local reason=$1
  shift
  if "$@" > "$tmp/output" 2>&1 || ! grep -Eq "$reason" "$tmp/output"; then
    tail -50 "$tmp/output" >&2
    echo "Erwarteter Fehler fehlt: $reason" >&2
    exit 1
  fi
  echo "Erwarteter Fehler bestätigt: $reason"
  check_removed
}

check_removed
expect_failure 'Could not find a valid Docker environment' \
  "${registration[@]}" run --rm --no-deps registration ./gradlew --no-daemon testcontainersTest

sed '/^COMMENT ON TABLE/,/;$/d' apps/backend/src/main/resources/schema.sql > "$tmp/schema.sql"
expect_failure 'documentsCredentialsOwnershipInPostgres.*FAILED' \
  "${containers[@]}" run --rm -v "$tmp/schema.sql:/app/src/main/resources/schema.sql:ro" \
  runner ./gradlew --no-daemon testcontainersTest --tests '*documentsCredentialsOwnershipInPostgres'

npm run test:registration | tee "$tmp/compose"
npm run test:testcontainers | tee "$tmp/containers"
for log in compose containers; do
  grep -Eo '[1-9][0-9]* Testfälle, Konkurrenz=true, Rollback=true' "$tmp/$log" > "$tmp/$log.count"
done
diff -u "$tmp/compose.count" "$tmp/containers.count"
check_removed
