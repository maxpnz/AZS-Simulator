#!/usr/bin/env bash
# Exercise signature/package compatibility on the disposable CI emulator.
set -euo pipefail

package=ru.azs.simulator
apk=android/app/build/outputs/apk/release/app-release.apk
previous="${RUNNER_TEMP:?Use only on the dedicated GitHub Actions emulator}/AZS-Simulator-v0.9.2.apk"
if [[ "${GITHUB_ACTIONS:-}" != true ]]; then
  echo 'This check must not run on a personal device.' >&2
  exit 1
fi
adb wait-for-device
curl --fail --silent --show-error --location --retry 2 --max-time 60 \
  -o "$previous" 'https://github.com/maxpnz/AZS-Simulator/releases/download/v0.9.2/AZS-Simulator-v0.9.2.apk'
printf '%s  %s\n' b496a6eb3261fa262b4d244b2da1bab26f206a1db5ccedff55302f81d22a9519 "$previous" | sha256sum --check
adb install "$previous"
meta(){ adb shell dumpsys package "$package" | tr -d '\r'; }
version_line(){ awk -v key="$1" '$1 ~ ("^"key"=") && !seen++{print $1}'; }
before="$(meta)"
test "$(version_line versionCode <<< "$before")" = versionCode=33
install_time_before="$(grep -m1 'firstInstallTime=' <<< "$before" | sed 's/^[[:space:]]*//')"
test -n "$install_time_before"
adb install -r "$apk"
after="$(meta)"
test "$(version_line versionCode <<< "$after")" = versionCode=34
test "$(grep -m1 'firstInstallTime=' <<< "$after" | sed 's/^[[:space:]]*//')" = "$install_time_before"
echo 'Android in-place upgrade 0.9.2 → 0.9.3 retained package install identity.'
