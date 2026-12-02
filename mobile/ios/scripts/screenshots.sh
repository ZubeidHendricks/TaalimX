#!/usr/bin/env bash
# App Store screenshots. Needs the local API on :4000 with demo data:
#   cd backend && npm run migrate && npm run seed && PORT=4000 npm run dev
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}
OUT=${OUT:-$PWD/screenshots}
xcodegen generate >/dev/null
shoot() { # device-name folder
  local id; id=$(xcrun simctl list devices available | grep -F "$1 (" | head -1 | grep -oE '[0-9A-F-]{36}')
  xcrun simctl boot "$id" 2>/dev/null || true; xcrun simctl bootstatus "$id" -b >/dev/null
  xcrun simctl status_bar "$id" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4 --operatorName ""
  TEST_RUNNER_SCREENSHOT_DIR="$OUT/$2" xcodebuild test -project TaalimX.xcodeproj -scheme TaalimX \
    -destination "id=$id" -derivedDataPath build/dd-shots -only-testing:TaalimXUITests 2>&1 | grep -E "Test Case .*(passed|failed)|error:" || true
}
shoot "iPhone 17 Pro Max" iphone-6.9
shoot "iPad Pro 13-inch (M5)" ipad-13
ls -R "$OUT"
