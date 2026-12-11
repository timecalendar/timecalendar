import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

export const APP_ID = "fr.samuelprak.timecalendar.dev"
export const APP_SCHEME = "timecalendar-dev"
export const DEFAULT_BRANCH = "main"
export const DEFAULT_REMOTE = "origin"
export const DEFAULT_PORT = 8081
export const DEFAULT_POLL_SECONDS = 10
export const DEFAULT_GRADLE_WORKERS = 4

const VALID_TARGETS = new Set(["android", "ios", "metro"])
const VALID_HOSTS = new Set(["lan", "localhost", "tunnel"])

const KNOWN_NATIVE_PACKAGE_PREFIXES = [
  "expo-",
  "@expo/",
  "react-native-",
  "@react-native/",
  "@react-native-firebase/",
  "@react-native-community/",
  "@shopify/",
  "@sentry/react-native",
]

const KNOWN_NATIVE_EXACT_PACKAGES = new Set([
  "expo",
  "react-native",
  "react-native-gesture-handler",
  "react-native-keyboard-controller",
  "react-native-mmkv",
  "react-native-nitro-modules",
  "react-native-pager-view",
  "react-native-reanimated",
  "react-native-safe-area-context",
  "react-native-screens",
  "react-native-svg",
  "react-native-webview",
  "react-native-worklets",
])

// Pure JS Expo packages that do not ship native Android/iOS code.
const KNOWN_JS_ONLY_EXPO_PACKAGES = new Set([
  "@expo/vector-icons",
  "expo-router",
])

export function defaultTargetForPlatform(platform = process.platform) {
  return platform === "darwin" ? "ios" : "android"
}

export function formatUsage() {
  return `Usage: pnpm playtest [options]
       pnpm --dir mobile playtest [options]
       node mobile/scripts/playtest.mjs [options]

Auto-follows origin/<branch> and keeps an Android emulator/device, iOS Simulator,
or LAN/Tailscale Metro dev client live-refreshed with the latest commits.

Targets:
  --target <android|ios|metro>  Target runtime (default: ios on macOS, android on Linux)
  --metro                       Shorthand for --target metro (for physical devices over LAN/Tailscale)
  --device [name]               With a name/UDID/serial: select simulator or device.
                                Bare flag without --target: shorthand for --target metro.

Device & emulator options:
  --avd <name>                  Android AVD name (env: PLAYTEST_ANDROID_AVD)
  --serial <id>                 Android adb device serial (physical phone or running emulator)
  --simulator <name|udid>       iOS Simulator name or UDID (env: PLAYTEST_IOS_SIMULATOR)
  --headless, --no-window       Start Android emulator without a GUI window
  --wsl-emulator                On WSL2, force the Linux emulator instead of Windows emulator.exe
  --keep-emulator               Do not stop an emulator started by this script on exit

Git & refresh options:
  --branch <name>               Branch to follow (default: ${DEFAULT_BRANCH})
  --remote <name>               Git remote to fetch from (default: ${DEFAULT_REMOTE})
  --poll <seconds>              Poll interval in seconds (default: ${DEFAULT_POLL_SECONDS}, env: PLAYTEST_POLL_SECONDS)
  --port <port>                 Metro bundler port (default: ${DEFAULT_PORT})
  --host <lan|localhost|tunnel> Metro host mode (default: lan for metro target, localhost otherwise)
  --gradle-workers <n>          Gradle --max-workers cap (default: ${DEFAULT_GRADLE_WORKERS}, env: PLAYTEST_GRADLE_WORKERS)
  --api-url <url>               Override EXPO_PUBLIC_API_URL for Metro/native builds
  --no-auto-rebuild             Warn instead of rebuilding native dev client on Tier 3 changes
  --force-rebuild               Rebuild and reinstall the native dev client on startup
  --once                        Run initial check/sync and exit instead of polling continuously
  --dry-run                     Print resolved plan and exit without modifying git or spawning tools
  -h, --help                    Show this help message

Interactive keys (when running in a TTY):
  r  Reload connected app(s)    f  Fetch origin/<branch> now
  b  Force native rebuild       o  Re-open dev client URL
  q  Quit cleanly`
}

function parsePositiveInt(
  value,
  flagName,
  { min = 1, max = Number.MAX_SAFE_INTEGER } = {},
) {
  if (value === undefined || !/^\d+$/.test(String(value))) {
    throw new Error(`${flagName} requires an integer between ${min} and ${max}`)
  }
  const parsed = Number.parseInt(String(value), 10)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${flagName} must be between ${min} and ${max}`)
  }
  return parsed
}

export function parseArgs(
  argv,
  env = process.env,
  platform = process.platform,
) {
  const defaultPoll = env.PLAYTEST_POLL_SECONDS
    ? parsePositiveInt(env.PLAYTEST_POLL_SECONDS, "PLAYTEST_POLL_SECONDS", {
        min: 1,
        max: 3600,
      })
    : DEFAULT_POLL_SECONDS

  const defaultGradleWorkers = env.PLAYTEST_GRADLE_WORKERS
    ? parsePositiveInt(env.PLAYTEST_GRADLE_WORKERS, "PLAYTEST_GRADLE_WORKERS", {
        min: 1,
        max: 32,
      })
    : DEFAULT_GRADLE_WORKERS

  const options = {
    target: undefined,
    avd: env.PLAYTEST_ANDROID_AVD || undefined,
    serial: undefined,
    device: env.PLAYTEST_IOS_SIMULATOR || undefined,
    branch: DEFAULT_BRANCH,
    remote: DEFAULT_REMOTE,
    pollSeconds: defaultPoll,
    port: DEFAULT_PORT,
    host: undefined,
    gradleWorkers: defaultGradleWorkers,
    apiUrl: undefined,
    autoRebuild: true,
    forceRebuild: false,
    headless: false,
    wslEmulator: env.PLAYTEST_WSL_EMULATOR === "1",
    keepEmulator: false,
    once: false,
    dryRun: false,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--") continue

    if (arg === "-h" || arg === "--help") {
      options.help = true
    } else if (arg === "--metro") {
      options.target = "metro"
    } else if (arg === "--target") {
      const value = argv[(i += 1)]
      if (!VALID_TARGETS.has(value)) {
        throw new Error("--target must be one of: android, ios, metro")
      }
      options.target = value
    } else if (arg === "--avd") {
      const value = argv[(i += 1)]
      if (!value || value.startsWith("-")) {
        throw new Error("--avd requires an AVD name")
      }
      options.avd = value
    } else if (arg === "--serial") {
      const value = argv[(i += 1)]
      if (!value || value.startsWith("-")) {
        throw new Error("--serial requires an adb device serial")
      }
      options.serial = value
    } else if (arg === "--simulator") {
      const value = argv[(i += 1)]
      if (!value || value.startsWith("-")) {
        throw new Error("--simulator requires a simulator name or UDID")
      }
      options.device = value
    } else if (arg === "--device") {
      const next = argv[i + 1]
      if (next && !next.startsWith("-")) {
        options.device = argv[(i += 1)]
      } else if (!options.target) {
        options.target = "metro"
      }
    } else if (arg === "--branch") {
      const value = argv[(i += 1)]
      if (!value || value.startsWith("-")) {
        throw new Error("--branch requires a branch name")
      }
      options.branch = value
    } else if (arg === "--remote") {
      const value = argv[(i += 1)]
      if (!value || value.startsWith("-")) {
        throw new Error("--remote requires a remote name")
      }
      options.remote = value
    } else if (arg === "--poll") {
      options.pollSeconds = parsePositiveInt(argv[(i += 1)], "--poll", {
        min: 1,
        max: 3600,
      })
    } else if (arg === "--port") {
      options.port = parsePositiveInt(argv[(i += 1)], "--port", {
        min: 1,
        max: 65535,
      })
    } else if (arg === "--host") {
      const value = argv[(i += 1)]
      if (!VALID_HOSTS.has(value)) {
        throw new Error("--host must be one of: lan, localhost, tunnel")
      }
      options.host = value
    } else if (arg === "--gradle-workers") {
      options.gradleWorkers = parsePositiveInt(
        argv[(i += 1)],
        "--gradle-workers",
        { min: 1, max: 32 },
      )
    } else if (arg === "--api-url") {
      const value = argv[(i += 1)]
      if (!value || value.startsWith("-")) {
        throw new Error("--api-url requires a URL")
      }
      options.apiUrl = value
    } else if (arg === "--no-auto-rebuild") {
      options.autoRebuild = false
    } else if (arg === "--force-rebuild") {
      options.forceRebuild = true
    } else if (arg === "--headless" || arg === "--no-window") {
      options.headless = true
    } else if (arg === "--wsl-emulator") {
      options.wslEmulator = true
    } else if (arg === "--keep-emulator") {
      options.keepEmulator = true
    } else if (arg === "--once") {
      options.once = true
    } else if (arg === "--dry-run") {
      options.dryRun = true
    } else {
      throw new Error(`Unknown option: ${arg}`)
    }
  }

  options.target = options.target ?? defaultTargetForPlatform(platform)
  options.host =
    options.host ?? (options.target === "metro" ? "lan" : "localhost")

  return options
}

export function isLikelyNativePackage(packageName) {
  if (KNOWN_JS_ONLY_EXPO_PACKAGES.has(packageName)) return false
  if (KNOWN_NATIVE_EXACT_PACKAGES.has(packageName)) return true
  return KNOWN_NATIVE_PACKAGE_PREFIXES.some((prefix) =>
    packageName.startsWith(prefix),
  )
}

export function diffPackageJson(beforeJson, afterJson) {
  let before
  let after
  try {
    before = beforeJson ? JSON.parse(beforeJson) : null
    after = afterJson ? JSON.parse(afterJson) : null
  } catch {
    return {
      nativeDepChanges: [],
      jsDepChanges: [],
      reanimatedConfigChanged: false,
      unparseable: true,
    }
  }
  if (!before || !after) {
    return {
      nativeDepChanges: [],
      jsDepChanges: [],
      reanimatedConfigChanged: false,
      unparseable: true,
    }
  }

  const beforeDeps = before.dependencies ?? {}
  const afterDeps = after.dependencies ?? {}
  const allDepNames = new Set([
    ...Object.keys(beforeDeps),
    ...Object.keys(afterDeps),
  ])

  const nativeDepChanges = []
  const jsDepChanges = []
  for (const name of [...allDepNames].sort()) {
    if (beforeDeps[name] !== afterDeps[name]) {
      if (isLikelyNativePackage(name)) {
        nativeDepChanges.push(name)
      } else {
        jsDepChanges.push(name)
      }
    }
  }

  const reanimatedConfigChanged =
    JSON.stringify(before.reanimated ?? null) !==
    JSON.stringify(after.reanimated ?? null)

  return {
    nativeDepChanges,
    jsDepChanges,
    reanimatedConfigChanged,
    unparseable: false,
  }
}

function isMobileTestOrMetaFile(relPath) {
  if (
    relPath.startsWith("mobile/e2e/") ||
    relPath.startsWith("mobile/perf/") ||
    relPath.startsWith("mobile/scripts/") ||
    relPath.startsWith("mobile/tools/") ||
    relPath.startsWith("mobile/jest/") ||
    relPath.startsWith("mobile/fastlane/") ||
    relPath.startsWith("mobile/codesigning/")
  ) {
    return true
  }
  if (
    /\.test\.[cm]?[jt]sx?$/.test(relPath) ||
    /\.spec\.[cm]?[jt]sx?$/.test(relPath) ||
    relPath.includes("/__fixtures__/") ||
    relPath.endsWith(".md")
  ) {
    return true
  }
  return [
    "mobile/oxlint.config.mts",
    "mobile/jest.config.js",
    "mobile/oxfmt.config.mts",
    "mobile/.gitignore",
    "mobile/eas.json",
    "mobile/orval.config.ts",
  ].includes(relPath)
}

function isNativeAffectingFile(relPath) {
  if (
    relPath === "mobile/app.config.ts" ||
    relPath === "mobile/app.config.js" ||
    relPath === "mobile/app.json"
  ) {
    return true
  }
  if (
    relPath.startsWith("mobile/plugins/") &&
    !relPath.includes("/__fixtures__/") &&
    !/\.test\.[cm]?[jt]sx?$/.test(relPath) &&
    !relPath.endsWith(".md")
  ) {
    return true
  }
  if (
    relPath.startsWith("mobile/modules/") &&
    !/\.test\.[cm]?[jt]sx?$/.test(relPath) &&
    !relPath.endsWith(".md")
  ) {
    return true
  }
  if (relPath.startsWith("mobile/firebase/") && !relPath.endsWith(".md")) {
    return true
  }
  if (relPath.startsWith("mobile/locales/")) {
    return true
  }
  if (
    relPath.startsWith("mobile/assets/images/") &&
    /(icon|splash)/i.test(relPath.slice("mobile/assets/images/".length))
  ) {
    return true
  }
  return false
}

// The repository is one pnpm workspace: the lockfile and the workspace settings
// (overrides, packageExtensions, allowBuilds) live at the root, not in mobile/.
const WORKSPACE_INSTALL_FILES = new Set([
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
])

function isDepsOrBundlerConfigFile(relPath) {
  return (
    WORKSPACE_INSTALL_FILES.has(relPath) ||
    relPath === "mobile/package.json" ||
    relPath === "mobile/metro.config.js" ||
    relPath === "mobile/metro.config.cjs" ||
    relPath === "mobile/metro.config.mjs" ||
    relPath === "mobile/babel.config.js" ||
    relPath === "mobile/babel.config.cjs" ||
    relPath === "mobile/babel.config.mjs" ||
    relPath === "mobile/tsconfig.json" ||
    relPath === "mobile/drizzle.config.ts"
  )
}

function needsFullJsReload(relPath) {
  return (
    relPath.startsWith("mobile/src/app/") ||
    relPath.startsWith("mobile/src/db/migrations/") ||
    relPath.endsWith(".sql") ||
    relPath.startsWith("mobile/src/i18n/") ||
    relPath.startsWith("mobile/src/config/")
  )
}

/**
 * Classifies a list of repo-relative changed paths into a 3-tier refresh plan:
 * - "none": no files under mobile/ changed
 * - "meta": only tests, scripts, docs, lint/jest configs under mobile/ changed
 * - "js": Tier 1 — JS/TS/asset change (Fast Refresh, plus optional Metro reload)
 * - "deps": Tier 2 — lockfile/JS dep/Metro/Babel config change (install + restart Metro --clear)
 * - "native": Tier 3 — native config, plugin, module, icon/splash, or native dep change
 */
export function classifyChanges(changedFiles, packageJsonDiff = null) {
  const normalized = changedFiles
    .map((file) => file.trim().replaceAll("\\", "/"))
    .filter(Boolean)

  const mobileFiles = normalized.filter(
    (file) => file.startsWith("mobile/") || WORKSPACE_INSTALL_FILES.has(file),
  )
  if (mobileFiles.length === 0) {
    return {
      tier: "none",
      files: [],
      triggers: [],
      needsInstall: false,
      needsMetroRestart: false,
      needsFullReload: false,
    }
  }

  const nativeTriggers = []
  const depsTriggers = []
  const jsFiles = []
  let needsInstall = false
  let needsMetroRestart = false
  let fullReload = false

  for (const file of mobileFiles) {
    if (isNativeAffectingFile(file)) {
      nativeTriggers.push(file)
      continue
    }

    if (file === "mobile/package.json") {
      needsInstall = true
      needsMetroRestart = true
      if (packageJsonDiff) {
        if (
          packageJsonDiff.unparseable ||
          packageJsonDiff.reanimatedConfigChanged ||
          packageJsonDiff.nativeDepChanges.length > 0
        ) {
          const detail = packageJsonDiff.reanimatedConfigChanged
            ? "mobile/package.json (reanimated)"
            : packageJsonDiff.nativeDepChanges.length > 0
              ? `mobile/package.json (${packageJsonDiff.nativeDepChanges.join(", ")})`
              : "mobile/package.json"
          nativeTriggers.push(detail)
        } else {
          depsTriggers.push(file)
        }
      } else {
        // Without a package.json diff, conservatively treat as deps (fingerprint check resolves native)
        depsTriggers.push(file)
      }
      continue
    }

    if (isDepsOrBundlerConfigFile(file)) {
      depsTriggers.push(file)
      if (WORKSPACE_INSTALL_FILES.has(file)) needsInstall = true
      needsMetroRestart = true
      continue
    }

    if (isMobileTestOrMetaFile(file)) {
      continue
    }

    jsFiles.push(file)
    if (needsFullJsReload(file)) {
      fullReload = true
    }
  }

  if (nativeTriggers.length > 0) {
    return {
      tier: "native",
      files: mobileFiles,
      triggers: nativeTriggers,
      needsInstall,
      needsMetroRestart: true,
      needsFullReload: true,
    }
  }

  if (depsTriggers.length > 0) {
    return {
      tier: "deps",
      files: mobileFiles,
      triggers: depsTriggers,
      needsInstall,
      needsMetroRestart,
      needsFullReload: true,
    }
  }

  if (jsFiles.length > 0) {
    return {
      tier: "js",
      files: jsFiles,
      triggers: jsFiles,
      needsInstall: false,
      needsMetroRestart: false,
      needsFullReload: fullReload,
    }
  }

  return {
    tier: "meta",
    files: mobileFiles,
    triggers: [],
    needsInstall: false,
    needsMetroRestart: false,
    needsFullReload: false,
  }
}

/**
 * Pure git working-tree and branch state decision for the auto-follow loop.
 */
export function evaluateGitState({
  porcelain,
  currentBranch,
  targetBranch,
  localSha,
  remoteSha,
  isAncestor,
  ahead = 0,
  behind = 0,
}) {
  const allStatusLines = (porcelain ?? "")
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")

  // Only tracked modifications/staged changes pause auto-pull; untracked files
  // ("?? ") never get overwritten by `git pull --ff-only` (git aborts safely on
  // collision).
  const dirtyFiles = allStatusLines.filter((line) => !line.startsWith("?? "))
  const untrackedCount = allStatusLines.length - dirtyFiles.length

  if (dirtyFiles.length > 0) {
    return {
      action: "pause-dirty",
      dirtyCount: dirtyFiles.length,
      dirtyFiles,
      untrackedCount,
    }
  }

  if (currentBranch !== targetBranch) {
    return {
      action: "pause-wrong-branch",
      currentBranch,
      targetBranch,
      untrackedCount,
    }
  }

  if (localSha === remoteSha) {
    return { action: "up-to-date", localSha, remoteSha, untrackedCount }
  }

  if (isAncestor) {
    return { action: "pull-ff", localSha, remoteSha, untrackedCount }
  }

  if (ahead > 0 && behind === 0) {
    return {
      action: "pause-ahead",
      ahead,
      behind,
      localSha,
      remoteSha,
      untrackedCount,
    }
  }

  return {
    action: "pause-diverged",
    ahead,
    behind,
    localSha,
    remoteSha,
    untrackedCount,
  }
}

export function parseAdbDevices(output) {
  const devices = []
  for (const rawLine of (output ?? "").split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith("List of devices") || line.startsWith("*")) {
      continue
    }
    const parts = line.split(/\s+/)
    const serial = parts[0]
    const state = parts[1]
    if (!serial || !state) continue
    const meta = {}
    for (const token of parts.slice(2)) {
      const idx = token.indexOf(":")
      if (idx > 0) {
        meta[token.slice(0, idx)] = token.slice(idx + 1)
      }
    }
    devices.push({
      serial,
      state,
      isEmulator: serial.startsWith("emulator-"),
      model: meta.model,
      device: meta.device,
      product: meta.product,
    })
  }
  return devices
}

function extractApiLevel(avdName) {
  const match = /api[_-]?(\d+)/i.exec(avdName)
  return match ? Number(match[1]) : -1
}

export function pickPreferredAvd(avds, requestedAvd, envAvd) {
  const list = avds.map((name) => name.trim()).filter(Boolean)
  if (requestedAvd) {
    return list.includes(requestedAvd) ? requestedAvd : requestedAvd
  }
  if (envAvd && list.includes(envAvd)) return envAvd
  const tc = list
    .filter((name) => /timecalendar/i.test(name))
    .sort((a, b) => extractApiLevel(b) - extractApiLevel(a))
  if (tc.length > 0) return tc[0]
  const byApi = [...list].sort(
    (a, b) => extractApiLevel(b) - extractApiLevel(a),
  )
  return byApi[0] ?? null
}

export function chooseEmulatorBackend({
  isWsl = false,
  headless = false,
  forceWslEmulator = false,
  windowsEmulator = null,
  windowsAvds = [],
  localEmulator = "emulator",
  localAvds = [],
  requestedAvd = undefined,
}) {
  if (!isWsl || headless || forceWslEmulator || !windowsEmulator) {
    return {
      backend: "local",
      emulator: localEmulator,
      avds: localAvds,
    }
  }

  if (requestedAvd) {
    if (windowsAvds.includes(requestedAvd)) {
      return {
        backend: "windows",
        emulator: windowsEmulator,
        avds: windowsAvds,
      }
    }
    if (localAvds.includes(requestedAvd)) {
      return {
        backend: "local",
        emulator: localEmulator,
        avds: localAvds,
      }
    }
  }

  if (windowsAvds.length > 0) {
    return {
      backend: "windows",
      emulator: windowsEmulator,
      avds: windowsAvds,
    }
  }

  return {
    backend: "local",
    emulator: localEmulator,
    avds: localAvds,
  }
}

export function buildWindowsProcessEnv(env = {}) {
  const next = { ...env }
  delete next.ANDROID_HOME
  delete next.ANDROID_SDK_ROOT
  delete next.ANDROID_AVD_HOME
  delete next.WSLENV
  delete next.DISPLAY
  delete next.WAYLAND_DISPLAY
  return next
}

export function resolveWindowsEmulatorLaunch({ avd, gpuOverride = undefined }) {
  const args = ["-avd", avd, "-no-boot-anim", "-no-snapshot-save"]
  if (gpuOverride) {
    args.push("-gpu", gpuOverride)
  }
  return {
    args,
    headless: false,
    gpuMode: gpuOverride || "native-auto",
  }
}

export function selectAndroidTarget({
  devices,
  avds,
  requestedSerial,
  requestedAvd,
  envAvd,
  emulatorAvdBySerial = {},
}) {
  const online = devices.filter((d) => d.state === "device")

  if (requestedSerial) {
    const found = online.find((d) => d.serial === requestedSerial)
    if (!found) {
      return {
        mode: "error",
        message: `Android device '${requestedSerial}' is not connected/online. Connected: ${
          online.map((d) => d.serial).join(", ") || "none"
        }`,
      }
    }
    return { mode: "use-device", device: found }
  }

  if (requestedAvd) {
    const runningMatch = online.find(
      (d) => d.isEmulator && emulatorAvdBySerial[d.serial] === requestedAvd,
    )
    if (runningMatch) {
      return { mode: "use-device", device: runningMatch }
    }
    return { mode: "boot-emulator", avd: requestedAvd }
  }

  if (online.length > 0) {
    // Prefer an already-connected physical device, else an already-running emulator.
    const physical = online.find((d) => !d.isEmulator)
    return { mode: "use-device", device: physical ?? online[0] }
  }

  const avd = pickPreferredAvd(avds, undefined, envAvd)
  if (!avd) {
    return {
      mode: "error",
      message:
        "No connected Android device and no Android Virtual Device (AVD) found. Create an AVD or plug in a phone with USB debugging enabled.",
    }
  }
  return { mode: "boot-emulator", avd }
}

export function selectIosSimulator(simctlJson, requestedDevice, envDevice) {
  let parsed
  try {
    parsed =
      typeof simctlJson === "string" ? JSON.parse(simctlJson) : simctlJson
  } catch {
    return null
  }
  const devicesByRuntime = parsed?.devices ?? {}
  const candidates = []

  for (const [runtime, list] of Object.entries(devicesByRuntime)) {
    if (!runtime.includes("iOS") || !Array.isArray(list)) continue
    const versionMatch = /iOS[-.](\d+)[-.](\d+)/.exec(runtime)
    const runtimeRank = versionMatch
      ? Number(versionMatch[1]) * 100 + Number(versionMatch[2])
      : 0

    for (const dev of list) {
      if (dev.isAvailable === false) continue
      candidates.push({
        udid: dev.udid,
        name: dev.name,
        state: dev.state,
        runtime,
        runtimeRank,
      })
    }
  }

  if (candidates.length === 0) return null

  const query = requestedDevice || envDevice
  if (query) {
    const byUdid = candidates.find(
      (c) => c.udid.toLowerCase() === query.toLowerCase(),
    )
    if (byUdid) return byUdid
    const exactName = candidates
      .filter((c) => c.name.toLowerCase() === query.toLowerCase())
      .sort((a, b) => b.runtimeRank - a.runtimeRank)[0]
    if (exactName) return exactName
    const partial = candidates
      .filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => b.runtimeRank - a.runtimeRank)[0]
    if (partial) return partial
    return null
  }

  const booted = candidates.find((c) => c.state === "Booted")
  if (booted) return booted

  const iphones = candidates
    .filter((c) => c.name.startsWith("iPhone"))
    .sort((a, b) => {
      if (b.runtimeRank !== a.runtimeRank) return b.runtimeRank - a.runtimeRank
      const aIsSe = /\bSE\b/i.test(a.name) ? 1 : 0
      const bIsSe = /\bSE\b/i.test(b.name) ? 1 : 0
      if (aIsSe !== bIsSe) return aIsSe - bIsSe
      return b.name.localeCompare(a.name)
    })

  return iphones[0] ?? candidates[0]
}

export function resolveEmulatorLaunch({
  avd,
  platform = process.platform,
  isWsl = false,
  env = {},
  hasWslgDisplay = false,
  hasWaylandSocket = false,
  headless = false,
  gpuOverride = undefined,
}) {
  const extraEnv = {}
  let useHeadless = headless

  if (platform === "linux" && !useHeadless) {
    const hasDisplayEnv = Boolean(env.DISPLAY || env.WAYLAND_DISPLAY)
    if (!hasDisplayEnv && isWsl && hasWslgDisplay) {
      extraEnv.DISPLAY = ":0"
      if (hasWaylandSocket) extraEnv.WAYLAND_DISPLAY = "wayland-0"
    } else if (!hasDisplayEnv) {
      useHeadless = true
    }
  }

  const args = ["-avd", avd, "-no-boot-anim", "-no-snapshot-save"]
  if (useHeadless) {
    args.push("-no-window", "-no-audio")
  }

  const gpuMode = gpuOverride || (useHeadless ? "swiftshader_indirect" : "auto")
  args.push("-gpu", gpuMode)

  return {
    args,
    extraEnv,
    headless: useHeadless,
    gpuMode,
  }
}

function isTailscaleIpv4(ip) {
  const parts = ip.split(".").map(Number)
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false
  // CGNAT 100.64.0.0/10 (100.64.0.0 - 100.127.255.255)
  return parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127
}

function isPrivateLanIpv4(ip) {
  const parts = ip.split(".").map(Number)
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false
  if (parts[0] === 192 && parts[1] === 168) return true
  if (parts[0] === 10) return true
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
  return false
}

const VIRTUAL_BRIDGE_INTERFACE =
  /^(docker\d*|br-[0-9a-f]+|veth|virbr|cni|flannel|cali|kube|podman)/i

export function resolveNetworkAddresses(networkInterfaces, overrideHost) {
  if (overrideHost) {
    return {
      primary: overrideHost,
      lan: [overrideHost],
      tailscale: [],
    }
  }

  const lan = []
  const tailscale = []
  const other = []

  for (const [ifaceName, entries] of Object.entries(networkInterfaces ?? {})) {
    if (!Array.isArray(entries) || VIRTUAL_BRIDGE_INTERFACE.test(ifaceName)) {
      continue
    }
    for (const entry of entries) {
      if (!entry || entry.internal) continue
      const family =
        typeof entry.family === "number" ? String(entry.family) : entry.family
      if (family !== "IPv4" && family !== "4") continue
      const addr = entry.address
      if (!addr) continue
      if (isTailscaleIpv4(addr)) {
        if (!tailscale.includes(addr)) tailscale.push(addr)
      } else if (isPrivateLanIpv4(addr)) {
        if (!lan.includes(addr)) lan.push(addr)
      } else {
        if (!other.includes(addr)) other.push(addr)
      }
    }
  }

  const primary = lan[0] ?? tailscale[0] ?? other[0] ?? "localhost"
  return { primary, lan, tailscale }
}

export function buildDevClientUrl(host, port) {
  const metroUrl = `http://${host}:${port}`
  return `${APP_SCHEME}://expo-development-client/?url=${encodeURIComponent(metroUrl)}`
}

export function parseFingerprintOutput(stdout) {
  const trimmed = (stdout ?? "").trim()
  if (!trimmed) throw new Error("Fingerprint command produced empty output")
  // Expo CLI may occasionally print a non-JSON notice before the JSON object; extract last JSON object.
  const firstBrace = trimmed.indexOf("{")
  const lastBrace = trimmed.lastIndexOf("}")
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("Fingerprint command did not output JSON")
  }
  const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1))
  const hash = parsed?.hash
  if (typeof hash !== "string" || !/^[a-f0-9]{8,128}$/i.test(hash)) {
    throw new Error("Fingerprint JSON did not contain a valid hash")
  }
  return hash
}

export function computeFallbackNativeHash(entries) {
  const hasher = createHash("sha256")
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path))
  for (const entry of sorted) {
    hasher.update(entry.path)
    hasher.update("\0")
    hasher.update(entry.content)
    hasher.update("\0")
  }
  return `fallback-${hasher.digest("hex").slice(0, 32)}`
}

export function readNativeHashRecord(filePath) {
  if (!existsSync(filePath)) return {}
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"))
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {}
  } catch {
    return {}
  }
}

export function writeNativeHashRecord(filePath, key, hash) {
  const existing = readNativeHashRecord(filePath)
  const next = {
    ...existing,
    [key]: {
      hash,
      builtAt: new Date().toISOString(),
    },
  }
  mkdirSync(dirname(filePath), { recursive: true })
  writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8")
  return next
}
