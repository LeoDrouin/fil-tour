#!/usr/bin/env bash
# Builds the Android app used by the phone tour (.maestro/): a Release build,
# like the one on the store, but without Supabase (no sign-in) and with its AI
# pointed at the stand-in server (scripts/mock-ai.mjs) on this computer.
# The iPhone tour on GitHub builds the same thing (.github/workflows/ios-tour.yml).
#
#   bash scripts/build-tour-android.sh            # then: adb install -r <printed apk>
#   bash scripts/build-tour-android.sh accounts   # the "accounts" tour (.maestro/admin):
#       sign-in and the admin space, against the stand-in Supabase in the same server.
set -euo pipefail
cd "$(dirname "$0")/.."
VARIANT=${1:-tour}

export EXPO_NO_DOTENV=1                      # ignore .env: no real Supabase, no real AI server
export EXPO_PUBLIC_FIL_API_URL=http://localhost:8787
export NODE_ENV=production
if [ "$VARIANT" = accounts ]; then
  export EXPO_PUBLIC_SUPABASE_URL=http://localhost:8787
  export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=mock-publishable-key
else
  unset EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
fi

# Generated once; delete android/ to regenerate (e.g. after changing app.json or plugins).
# Prebuild also rewrites package.json's scripts: keep ours.
if [ ! -d android ]; then
  cp package.json /tmp/fil-package.json
  npx expo prebuild --platform android --no-install
  cp /tmp/fil-package.json package.json
fi

# The stand-in AI server speaks plain http on localhost; Android refuses that
# in Release builds unless the app allows it. Only this test build does.
MANIFEST=android/app/src/main/AndroidManifest.xml
grep -q 'usesCleartextTraffic="true"' "$MANIFEST" || sed -i 's/<application /<application android:usesCleartextTraffic="true" /' "$MANIFEST"

# The two variants differ only by values inlined into the JS bundle: make sure
# neither Gradle nor Metro reuses the other variant's bundle.
rm -rf android/app/build/generated/assets/createBundleReleaseJsAndAssets android/app/build/generated/res/createBundleReleaseJsAndAssets "${TMPDIR:-${TEMP:-/tmp}}/metro-cache"

cd android
./gradlew assembleRelease -PreactNativeArchitectures=x86_64 --console=plain
OUT="$PWD/app/build/outputs/apk/release"
cp "$OUT/app-release.apk" "$OUT/fil-$VARIANT.apk"
ls -1 "$OUT/fil-$VARIANT.apk"
