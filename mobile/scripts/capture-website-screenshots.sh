#!/usr/bin/env bash
# Reproducibly captures the 12 iOS Simulator screenshots used on the TimeCalendar
# website (FR + EN × Light + Dark × Home / Calendar / Tasks) using the dev-only
# deterministic showcase seeder (`timecalendar-dev://dev-screenshot`).
#
# Usage (from mobile/ or repo root on macOS with Xcode):
#   ./mobile/scripts/capture-website-screenshots.sh
#   ./mobile/scripts/capture-website-screenshots.sh --build
#   ./mobile/scripts/capture-website-screenshots.sh --device "iPhone 18 Pro Max"
#   ./mobile/scripts/capture-website-screenshots.sh --app /path/to/TimeCalendarDev.app
#
# Options:
#   --device <name>       Simulator device type name (default: "iPhone 18 Pro")
#   --runtime <id>        Simulator runtime identifier or suffix (default: latest available iOS)
#   --udid <udid>         Reuse a specific existing simulator UDID
#   --out <dir>           Output directory (default: web/src/modules/home/assets/screenshots)
#   --app <path>          Install this .app bundle onto the simulator before capturing
#   --build               Prebuild + compile Release iphonesimulator dev variant before capturing
#   --settle <seconds>    Seconds to wait after each deep link (default: 3)
#   --reset               Reset screenshot demo mode when finished
#   --help                Show this help
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$MOBILE_DIR/.." && pwd)"

APP_ID="fr.samuelprak.timecalendar.dev"
SCHEME_PREFIX="timecalendar-dev"
DEVICE_TYPE_NAME="iPhone 18 Pro"
RUNTIME_FILTER=""
SIMULATOR_UDID="${SIMULATOR_UDID:-}"
OUT_DIR="$REPO_ROOT/web/src/modules/home/assets/screenshots"
APP_PATH=""
DO_BUILD=0
SETTLE_SECONDS=3
DO_RESET=0

usage() {
  sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
  case "$1" in
    --device)
      DEVICE_TYPE_NAME="$2"
      shift 2
      ;;
    --runtime)
      RUNTIME_FILTER="$2"
      shift 2
      ;;
    --udid)
      SIMULATOR_UDID="$2"
      shift 2
      ;;
    --out)
      OUT_DIR="$2"
      shift 2
      ;;
    --app)
      APP_PATH="$2"
      shift 2
      ;;
    --build)
      DO_BUILD=1
      shift
      ;;
    --settle)
      SETTLE_SECONDS="$2"
      shift 2
      ;;
    --reset)
      DO_RESET=1
      shift
      ;;
    --help | -h)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Error: iOS Simulator capture requires macOS with Xcode installed." >&2
  exit 1
fi

command -v xcrun >/dev/null 2>&1 || {
  echo "Error: xcrun not found. Install Xcode command-line tools." >&2
  exit 1
}

build_ios_dev_app() {
  echo "==> Prebuilding iOS (APP_VARIANT=development)..."
  (
    cd "$MOBILE_DIR"
    APP_VARIANT=development \
    BACKEND_ENVIRONMENT_CAPABILITY=development \
    EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-http://localhost:3005}" \
      pnpm exec expo prebuild --platform ios --clean
  )

  echo "==> Compiling Release iphonesimulator app (embeds JS bundle, no Metro needed)..."
  (
    cd "$MOBILE_DIR/ios"
    local workspace scheme
    workspace="$(ls -d ./*.xcworkspace | head -n 1)"
    scheme="$(basename "$workspace" .xcworkspace)"
    echo "    workspace=$workspace scheme=$scheme"
    APP_VARIANT=development \
    BACKEND_ENVIRONMENT_CAPABILITY=development \
    EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-http://localhost:3005}" \
      xcodebuild \
        -workspace "$workspace" \
        -scheme "$scheme" \
        -configuration Release \
        -sdk iphonesimulator \
        -derivedDataPath build \
        CODE_SIGNING_ALLOWED=NO \
        build
  )

  APP_PATH="$(find "$MOBILE_DIR/ios/build/Build/Products/Release-iphonesimulator" -maxdepth 1 -name '*.app' | head -n 1)"
  if [ -z "$APP_PATH" ] || [ ! -d "$APP_PATH" ]; then
    echo "Error: built .app bundle not found under mobile/ios/build/Build/Products/Release-iphonesimulator" >&2
    exit 1
  fi
  echo "==> Built: $APP_PATH"
}

resolve_or_create_simulator() {
  if [ -n "$SIMULATOR_UDID" ]; then
    echo "==> Using provided simulator UDID: $SIMULATOR_UDID"
    return
  fi

  local resolved
  resolved="$(python3 - "$DEVICE_TYPE_NAME" "$RUNTIME_FILTER" <<'PY'
import json
import re
import subprocess
import sys

device_name = sys.argv[1]
runtime_filter = sys.argv[2]

def run_json(*args):
    out = subprocess.check_output(["xcrun", "simctl", *args, "--json"], text=True)
    return json.loads(out)

runtimes = [
    r for r in run_json("list", "runtimes", "available")["runtimes"]
    if r.get("identifier", "").startswith("com.apple.CoreSimulator.SimRuntime.iOS-")
]
if runtime_filter:
    runtimes = [
        r for r in runtimes
        if runtime_filter in r["identifier"] or runtime_filter in r.get("version", "")
    ]
if not runtimes:
    sys.exit("NO_RUNTIME")

def version_key(r):
    return tuple(int(p) for p in re.findall(r"\d+", r.get("version", "0")))

runtimes.sort(key=version_key, reverse=True)

def find_supported_type(runtime, name):
    return next(
        (dt for dt in runtime.get("supportedDeviceTypes", []) if dt.get("name") == name),
        None,
    )

target_runtime_obj = None
match_type = None
effective_device_name = device_name

for r in runtimes:
    dt = find_supported_type(r, device_name)
    if dt is not None:
        target_runtime_obj = r
        match_type = dt
        break

if target_runtime_obj is None:
    target_runtime_obj = runtimes[0]
    supported = target_runtime_obj.get("supportedDeviceTypes", [])

    def iphone_gen(name):
        m = re.match(r"^iPhone (\d+)(.*)$", name)
        return (int(m.group(1)), m.group(2).strip()) if m else None

    want_pro_max = "Pro Max" in device_name
    want_pro = "Pro" in device_name and not want_pro_max

    candidates = []
    for dt in supported:
        parsed = iphone_gen(dt.get("name", ""))
        if not parsed:
            continue
        gen, suffix = parsed
        if want_pro_max and suffix == "Pro Max":
            candidates.append((gen, dt))
        elif want_pro and suffix == "Pro":
            candidates.append((gen, dt))
        elif not want_pro and not want_pro_max and suffix == "":
            candidates.append((gen, dt))

    if candidates:
        candidates.sort(key=lambda item: item[0], reverse=True)
        match_type = candidates[0][1]
        effective_device_name = match_type["name"]
        print(
            f"Note: {device_name} requires a newer iOS runtime than installed "
            f"(latest available: iOS {target_runtime_obj.get('version', '?')}); "
            f"falling back to {effective_device_name}.",
            file=sys.stderr,
        )
    else:
        sys.exit(f"NO_COMPATIBLE_DEVICETYPE:{device_name}")

target_runtime = target_runtime_obj["identifier"]
sim_label = f"TimeCalendar Screenshots ({effective_device_name})"

devices_by_runtime = run_json("list", "devices", "available")["devices"]
for candidate_name in (sim_label, effective_device_name):
    for d in devices_by_runtime.get(target_runtime, []):
        if d.get("name") == candidate_name and d.get("isAvailable", True):
            print(f"EXISTING\t{d['udid']}\t{d['name']}\t{target_runtime}")
            sys.exit(0)

udid = subprocess.check_output(
    ["xcrun", "simctl", "create", sim_label, match_type["identifier"], target_runtime],
    text=True,
).strip()
print(f"CREATED\t{udid}\t{sim_label}\t{target_runtime}")
PY
)"
  local kind udid name runtime
  IFS=$'\t' read -r kind udid name runtime <<< "$resolved"
  SIMULATOR_UDID="$udid"
  echo "==> Simulator ($kind): $name [$SIMULATOR_UDID] on $runtime"
}

apply_status_bar() {
  xcrun simctl status_bar "$SIMULATOR_UDID" override \
    --time 9:41 \
    --dataNetwork wifi \
    --wifiMode active \
    --wifiBars 3 \
    --cellularMode active \
    --cellularBars 4 \
    --batteryState charged \
    --batteryLevel 100
}

confirm_ios_open_prompt_if_present() {
  # On a fresh simulator, iOS may show a one-time "Open in TimeCalendar?" sheet
  # the very first time a custom URL scheme is invoked, or a notifications
  # permission alert on cold start. If Maestro is available, dismiss them
  # automatically so captures stay clean.
  if ! command -v maestro >/dev/null 2>&1; then
    return
  fi
  local tmp_flow
  tmp_flow="$(mktemp /tmp/tc-confirm-deeplink.XXXXXX.yaml)"
  cat > "$tmp_flow" <<EOF
appId: $APP_ID
---
- extendedWaitUntil:
    visible: "Open in .*"
    timeout: 3000
    optional: true
- tapOn:
    text: "Open"
    optional: true
- extendedWaitUntil:
    visible: ".*Would Like to Send You Notifications.*"
    timeout: 2000
    optional: true
- tapOn:
    text: "Allow"
    optional: true
EOF
  maestro --device "$SIMULATOR_UDID" test "$tmp_flow" >/dev/null 2>&1 || true
  rm -f "$tmp_flow"
}

if [ "$DO_BUILD" -eq 1 ]; then
  build_ios_dev_app
fi

resolve_or_create_simulator

echo "==> Booting simulator..."
xcrun simctl boot "$SIMULATOR_UDID" >/dev/null 2>&1 || true
xcrun simctl bootstatus "$SIMULATOR_UDID" -b

# Use 24-hour clock consistently across FR and EN so hour gutters align identically.
xcrun simctl spawn "$SIMULATOR_UDID" defaults write NSGlobalDomain AppleICUForce24HourTime -bool true >/dev/null 2>&1 || true

if [ -n "$APP_PATH" ]; then
  echo "==> Installing $APP_PATH..."
  xcrun simctl install "$SIMULATOR_UDID" "$APP_PATH"
elif [ -d "$MOBILE_DIR/ios/build/Build/Products/Release-iphonesimulator" ]; then
  auto_app="$(find "$MOBILE_DIR/ios/build/Build/Products/Release-iphonesimulator" -maxdepth 1 -name '*.app' | head -n 1 || true)"
  if [ -n "$auto_app" ]; then
    echo "==> Installing existing build $auto_app..."
    xcrun simctl install "$SIMULATOR_UDID" "$auto_app"
  fi
fi

mkdir -p "$OUT_DIR"

echo "==> Launching $APP_ID..."
xcrun simctl terminate "$SIMULATOR_UDID" "$APP_ID" >/dev/null 2>&1 || true
xcrun simctl launch "$SIMULATOR_UDID" "$APP_ID" >/dev/null
sleep 4

apply_status_bar

# Warm the custom URL scheme once and dismiss any first-run iOS confirmation alert,
# then relaunch once so Calendar mounts with the persisted 74 px/hr zoom and week view.
xcrun simctl openurl "$SIMULATOR_UDID" "${SCHEME_PREFIX}://dev-screenshot?locale=fr&theme=light&screen=home"
confirm_ios_open_prompt_if_present
sleep "$SETTLE_SECONDS"
xcrun simctl terminate "$SIMULATOR_UDID" "$APP_ID" >/dev/null 2>&1 || true
xcrun simctl launch "$SIMULATOR_UDID" "$APP_ID" >/dev/null
sleep 4
apply_status_bar

capture_shot() {
  local locale="$1"
  local theme="$2"
  local screen="$3"
  local suffix=""
  if [ "$theme" = "dark" ]; then
    suffix="-dark"
  fi
  local target="$OUT_DIR/${locale}-${screen}${suffix}.png"
  local url="${SCHEME_PREFIX}://dev-screenshot?locale=${locale}&theme=${theme}&screen=${screen}"

  echo "    -> Capturing $(basename "$target") ($url)"
  xcrun simctl openurl "$SIMULATOR_UDID" "$url"
  sleep "$SETTLE_SECONDS"
  apply_status_bar
  xcrun simctl io "$SIMULATOR_UDID" screenshot --type=png "$target" >/dev/null
}

for locale in fr en; do
  for theme in light dark; do
    echo "==> Switching appearance to $theme (locale=$locale)..."
    xcrun simctl ui "$SIMULATOR_UDID" appearance "$theme"
    sleep 1
    apply_status_bar

    for screen in home calendar tasks; do
      capture_shot "$locale" "$theme" "$screen"
    done
  done
done

if [ "$DO_RESET" -eq 1 ]; then
  echo "==> Resetting screenshot demo mode..."
  xcrun simctl openurl "$SIMULATOR_UDID" "${SCHEME_PREFIX}://dev-screenshot?action=reset"
  sleep 1
fi

echo ""
echo "==> Captured 12 screenshots in $OUT_DIR:"
for file in \
  fr-home.png fr-home-dark.png \
  fr-calendar.png fr-calendar-dark.png \
  fr-tasks.png fr-tasks-dark.png \
  en-home.png en-home-dark.png \
  en-calendar.png en-calendar-dark.png \
  en-tasks.png en-tasks-dark.png; do
  dims="$(sips -g pixelWidth -g pixelHeight "$OUT_DIR/$file" 2>/dev/null | awk '/pixelWidth/{w=$2} /pixelHeight/{h=$2} END{print w "x" h}')"
  printf "    %-22s %s\n" "$file" "$dims"
done
