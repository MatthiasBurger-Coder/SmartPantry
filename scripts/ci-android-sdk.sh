#!/usr/bin/env bash
set -euo pipefail

# Der Ubuntu-Runner setzt ANDROID_HOME, aber nicht zwingend den Suchpfad.
tools="${ANDROID_HOME:?Android SDK fehlt}/cmdline-tools/latest/bin"
if [[ ! -x "$tools/sdkmanager" ]]; then
  echo "Android Command Line Tools fehlen unter ANDROID_HOME" >&2
  exit 1
fi
printf '%s\n' "$tools" "$ANDROID_HOME/platform-tools" >> "$GITHUB_PATH"
"$tools/sdkmanager" 'platforms;android-37.0' 'build-tools;36.0.0' 'build-tools;37.0.0' \
  'ndk;27.1.12297006' 'cmake;3.22.1'
