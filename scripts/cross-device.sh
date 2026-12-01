#!/usr/bin/env bash
# Phone <-> computer, for real: the Android emulator (the "accounts" build,
# bash scripts/build-tour-android.sh accounts, installed) and the web app in
# Chrome share one account through the stand-in server and sync.
#   node scripts/mock-ai.mjs  (and the web app on :8099, or DESKTOP_BUILD=1 on :8098)
#   bash scripts/cross-device.sh
set -euo pipefail
cd "$(dirname "$0")/.."
MAESTRO="${MAESTRO:-$LOCALAPPDATA/maestro/bin/maestro.bat}"
"$MAESTRO" test .maestro/sync/phone-1-turn-on.yaml
CROSS_DEVICE=1 npx playwright test 16-cross-device --project=chrome
"$MAESTRO" test .maestro/sync/phone-2-sees-computer.yaml
echo "cross-device: phone and computer in sync"
