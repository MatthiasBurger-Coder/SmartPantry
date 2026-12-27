#!/usr/bin/env bash
# Nur auf einem frischen, isolierten Runner mit synthetischen Testdaten.
set -euo pipefail

playwright() {
  # Getrennte Ausgaben erhalten die Bild- und axe-Diagnosen beim Logging-Lauf.
  local group=$1
  shift
  npx playwright test --forbid-only --output="test-results/$group" \
    --reporter=list,./scripts/ci-playwright.mjs "$@"
}

if [[ "$SUITE" == android ]]; then
  export ANDROID_SERIAL
  ANDROID_SERIAL=$(adb get-serialno)
  [[ $ANDROID_SERIAL =~ ^emulator-[0-9]+$ ]]
  adb install apps/mobile/android/app/build/outputs/apk/release/app-release.apk
  export SMARTPANTRY_ANDROID_E2E=1
fi

echo 'READY=true' >> "$GITHUB_ENV"
case "$SUITE" in
  fast)
    # Immer alle Schnelltests, auch wenn npm ci Dateien erzeugt hat.
    npm run check -- --all
    node scripts/check-app-import.mjs
    npm run build
    ;;
  postgres)
    bash scripts/check-postgres.sh
    ;;
  mailpit)
    trap 'docker compose down -v' EXIT
    npm run test:mail
    ;;
  chromium)
    playwright chromium --grep-invert 'LOG-14'
    if [[ "$LOGGING" == true ]]; then
      playwright logging e2e/logging.spec.mjs
    fi
    ;;
  android)
    # Die Speicherprüfung benötigt die frische Installation ohne alte Ereignisse.
    if [[ "$LOGGING" == true ]]; then
      playwright logging e2e/logging.spec.mjs --grep 'Korrelation'
    fi
    playwright android e2e/admin.spec.mjs --grep @smoke
    ;;
  mutation)
    python3 scripts/calibrate.py --run
    ;;
  *) exit 2 ;;
esac
