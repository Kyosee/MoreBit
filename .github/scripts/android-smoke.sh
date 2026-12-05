#!/usr/bin/env bash
set -euo pipefail

capture() {
  adb exec-out screencap -p > "$RUNNER_TEMP/morebit-android.png" || true
  adb logcat -d > "$RUNNER_TEMP/morebit-logcat.txt" || true
}
trap capture EXIT

apks=(release/*_android.apk)
test "${#apks[@]}" -eq 1
adb install "${apks[0]}"
adb logcat -c
adb shell am start -W -n app.morebit.mobile/.MainActivity

for attempt in {1..12}; do
  adb shell pidof app.morebit.mobile
  if adb shell uiautomator dump /sdcard/morebit-ui.xml &&
    adb pull /sdcard/morebit-ui.xml "$RUNNER_TEMP/morebit-ui.xml"; then
    # The emulator's launcher can hang during cold boot and cover the app.
    if grep -Fq "text=\"Pixel Launcher isn't responding\"" "$RUNNER_TEMP/morebit-ui.xml"; then
      echo 'Closing the unresponsive emulator launcher before checking MoreBit.'
      adb shell am force-stop com.google.android.apps.nexuslauncher
      adb shell am start -W -n app.morebit.mobile/.MainActivity
    # MoreBit follows the system language, and the emulator image is English.
    elif grep -Fq 'package="app.morebit.mobile"' "$RUNNER_TEMP/morebit-ui.xml" &&
      grep -Eq '总览|账本|记一笔|可花|text="(Overview|Ledger)"|Left to spend' "$RUNNER_TEMP/morebit-ui.xml"; then
      exit 0
    fi
  fi
  sleep 2
done

echo 'MoreBit did not render the overview page within the startup check.' >&2
exit 1
