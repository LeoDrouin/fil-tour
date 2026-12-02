#!/usr/bin/env bash
# The web tour (tests/desktop) in the REAL Chrome of the Android emulator or a
# phone plugged in (adb), on the production build: the phone's own screen,
# touch, keyboard and address bar.
#   bash scripts/phone-browser-android.sh            # every flow
#   bash scripts/phone-browser-android.sh 05-reply   # some flows
# Once per emulator: Chrome opened once past its welcome screens, and
# chrome://flags "Enable command line on non-rooted devices" turned on.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="${LOCALAPPDATA:-}/Android/Sdk/platform-tools:$PATH"
export MSYS_NO_PATHCONV=1
adb get-state >/dev/null
# The phone reaches the PC's test servers at its own "localhost" (a secure origin, like https).
for port in 8787 8098; do adb reverse "tcp:$port" "tcp:$port" >/dev/null; done
# Lets Playwright give Chrome its start options (Chrome reads them only for the "debug app").
adb shell am set-debug-app --persistent com.android.chrome
adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS || true
REAL_PHONE=android DESKTOP_BUILD=1 npx playwright test --project=android-real "$@"
