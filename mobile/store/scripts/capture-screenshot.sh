#!/bin/sh
# Saves the current screen of a booted iOS simulator or a connected Android
# device as a raw store capture, with a clean status bar (9:41, full battery,
# full signal). See mobile/store/README.md for the shot list.
#
#   sh store/scripts/capture-screenshot.sh <iphone|ipad|android> <en|fr> <NN-name>
#   sh store/scripts/capture-screenshot.sh iphone fr 01-week
#
# iOS uses the booted simulator (SIMULATOR_UDID picks one when several are
# booted). Android uses adb's device (ANDROID_SERIAL picks one). Then run
# `node store/scripts/render-store-graphics.mjs screenshots`.
set -eu

if [ $# -ne 3 ]; then
  echo "Usage: $0 <iphone|ipad|android> <en|fr> <NN-name>" >&2
  exit 1
fi

device=$1
language=$2
name=$3

case $language in
  en | fr) ;;
  *) echo "Language must be en or fr, not $language" >&2 && exit 1 ;;
esac
case $name in
  [0-9][0-9]-*) ;;
  *) echo "Name the capture NN-name (e.g. 01-week), not $name" >&2 && exit 1 ;;
esac

store=$(cd "$(dirname "$0")/.." && pwd)
out="$store/screenshots/raw/$device/$language/$name.png"
mkdir -p "$(dirname "$out")"

case $device in
  iphone | ipad)
    simulator=${SIMULATOR_UDID:-booted}
    xcrun simctl status_bar "$simulator" override --time 9:41 \
      --dataNetwork wifi --wifiMode active --wifiBars 3 \
      --cellularMode active --cellularBars 4 \
      --batteryState charged --batteryLevel 100
    xcrun simctl io "$simulator" screenshot --type=png "$out"
    ;;
  android)
    adb shell settings put global sysui_demo_allowed 1
    adb shell am broadcast -a com.android.systemui.demo -e command enter > /dev/null
    adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941 > /dev/null
    adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false > /dev/null
    adb shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4 -e mobile show -e level 4 > /dev/null
    adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false > /dev/null
    sleep 1
    adb exec-out screencap -p > "$out"
    adb shell am broadcast -a com.android.systemui.demo -e command exit > /dev/null
    ;;
  *)
    echo "Device must be iphone, ipad or android, not $device" >&2
    exit 1
    ;;
esac

echo "Saved $out"
