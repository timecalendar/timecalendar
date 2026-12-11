import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"

import {
  APP_SCHEME,
  buildDevClientUrl,
  buildWindowsProcessEnv,
  chooseEmulatorBackend,
  classifyChanges,
  computeFallbackNativeHash,
  DEFAULT_BRANCH,
  DEFAULT_GRADLE_WORKERS,
  DEFAULT_POLL_SECONDS,
  DEFAULT_PORT,
  diffPackageJson,
  evaluateGitState,
  formatUsage,
  isLikelyNativePackage,
  parseAdbDevices,
  parseArgs,
  parseFingerprintOutput,
  pickPreferredAvd,
  readNativeHashRecord,
  resolveEmulatorLaunch,
  resolveNetworkAddresses,
  resolveWindowsEmulatorLaunch,
  selectAndroidTarget,
  selectIosSimulator,
  writeNativeHashRecord,
} from "./playtest-lib.mjs"

describe("parseArgs", () => {
  it("picks sensible platform defaults", () => {
    const linux = parseArgs([], {}, "linux")
    assert.equal(linux.target, "android")
    assert.equal(linux.host, "localhost")
    assert.equal(linux.pollSeconds, DEFAULT_POLL_SECONDS)
    assert.equal(linux.port, DEFAULT_PORT)
    assert.equal(linux.branch, DEFAULT_BRANCH)
    assert.equal(linux.gradleWorkers, DEFAULT_GRADLE_WORKERS)
    assert.equal(linux.autoRebuild, true)

    const mac = parseArgs([], {}, "darwin")
    assert.equal(mac.target, "ios")
    assert.equal(mac.host, "localhost")
  })

  it("supports --target metro, --metro, and bare --device shorthands", () => {
    const viaMetro = parseArgs(["--metro", "--port", "8082"], {}, "linux")
    assert.equal(viaMetro.target, "metro")
    assert.equal(viaMetro.host, "lan")
    assert.equal(viaMetro.port, 8082)

    const viaBareDevice = parseArgs(["--device"], {}, "linux")
    assert.equal(viaBareDevice.target, "metro")
    assert.equal(viaBareDevice.host, "lan")

    const namedDevice = parseArgs(
      ["--target", "ios", "--device", "iPhone 17"],
      {},
      "darwin",
    )
    assert.equal(namedDevice.target, "ios")
    assert.equal(namedDevice.device, "iPhone 17")
    assert.equal(namedDevice.host, "localhost")
  })

  it("parses all flags and env var defaults", () => {
    const opts = parseArgs(
      [
        "--",
        "--target",
        "android",
        "--avd",
        "pixel_api35",
        "--poll",
        "15",
        "--port",
        "8090",
        "--branch",
        "develop",
        "--no-auto-rebuild",
        "--headless",
        "--keep-emulator",
        "--once",
        "--dry-run",
        "--gradle-workers",
        "2",
        "--api-url",
        "http://localhost:3005",
      ],
      { PLAYTEST_POLL_SECONDS: "20" },
      "linux",
    )
    assert.equal(opts.avd, "pixel_api35")
    assert.equal(opts.pollSeconds, 15)
    assert.equal(opts.port, 8090)
    assert.equal(opts.branch, "develop")
    assert.equal(opts.autoRebuild, false)
    assert.equal(opts.headless, true)
    assert.equal(opts.keepEmulator, true)
    assert.equal(opts.once, true)
    assert.equal(opts.dryRun, true)
    assert.equal(opts.gradleWorkers, 2)
    assert.equal(opts.apiUrl, "http://localhost:3005")
  })

  it("rejects invalid arguments clearly", () => {
    assert.throws(() => parseArgs(["--target", "web"], {}, "linux"), /--target/)
    assert.throws(() => parseArgs(["--poll", "0"], {}, "linux"), /--poll/)
    assert.throws(() => parseArgs(["--port", "99999"], {}, "linux"), /--port/)
    assert.throws(() => parseArgs(["--host", "wifi"], {}, "linux"), /--host/)
    assert.throws(() => parseArgs(["--bogus"], {}, "linux"), /Unknown option/)
  })
})

describe("classifyChanges & diffPackageJson", () => {
  it("returns none when only non-mobile files changed", () => {
    const res = classifyChanges([
      "server/src/app.module.ts",
      "web/src/pages/index.tsx",
      "docs/mobile/architecture-book/runtime.md",
    ])
    assert.equal(res.tier, "none")
  })

  it("returns meta when only mobile tests, scripts, or docs changed", () => {
    const res = classifyChanges([
      "mobile/src/features/calendar/data/utils.test.ts",
      "mobile/scripts/playtest.mjs",
      "mobile/e2e/run_e2e.sh",
      "mobile/perf/README.md",
    ])
    assert.equal(res.tier, "meta")
  })

  it("classifies Tier 1 JS/asset edits and detects full-reload triggers", () => {
    const simpleJs = classifyChanges([
      "mobile/src/features/calendar/ui/day-view.tsx",
      "mobile/assets/images/calendar-empty.png",
    ])
    assert.equal(simpleJs.tier, "js")
    assert.equal(simpleJs.needsFullReload, false)

    const routeChange = classifyChanges(["mobile/src/app/(tabs)/calendar.tsx"])
    assert.equal(routeChange.tier, "js")
    assert.equal(routeChange.needsFullReload, true)

    const migrationChange = classifyChanges([
      "mobile/src/db/migrations/0003_add_index.sql",
    ])
    assert.equal(migrationChange.tier, "js")
    assert.equal(migrationChange.needsFullReload, true)
  })

  it("classifies Tier 2 deps, lockfile, and bundler config changes", () => {
    const lockOnly = classifyChanges([
      "pnpm-lock.yaml",
      "mobile/src/features/settings/ui/screen.tsx",
    ])
    assert.equal(lockOnly.tier, "deps")
    assert.equal(lockOnly.needsInstall, true)
    assert.equal(lockOnly.needsMetroRestart, true)

    const metroConfig = classifyChanges(["mobile/metro.config.js"])
    assert.equal(metroConfig.tier, "deps")
    assert.equal(metroConfig.needsInstall, false)
    assert.equal(metroConfig.needsMetroRestart, true)

    // The lockfile and workspace settings live at the repository root.
    const workspaceSettings = classifyChanges(["pnpm-workspace.yaml"])
    assert.equal(workspaceSettings.tier, "deps")
    assert.equal(workspaceSettings.needsInstall, true)
    assert.equal(workspaceSettings.needsMetroRestart, true)

    const serverOnly = classifyChanges([
      "server/src/main.ts",
      "web/package.json",
    ])
    assert.equal(serverOnly.tier, "none")
    assert.equal(serverOnly.needsInstall, false)
  })

  it("documents the root pnpm playtest command", () => {
    assert.match(formatUsage(), /^Usage: pnpm playtest \[options\]/)
    assert.doesNotMatch(formatUsage(), /npm run playtest/)
  })

  it("distinguishes JS-only package.json updates from native package updates", () => {
    const basePkg = JSON.stringify({
      dependencies: {
        "date-fns": "^4.4.0",
        "expo-camera": "~58.0.0",
        "react-native-reanimated": "4.7.1",
      },
      reanimated: {
        staticFeatureFlags: { ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS: true },
      },
    })

    const jsOnlyPkg = JSON.stringify({
      dependencies: {
        "date-fns": "^4.5.0",
        "expo-camera": "~58.0.0",
        "react-native-reanimated": "4.7.1",
      },
      reanimated: {
        staticFeatureFlags: { ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS: true },
      },
    })

    const jsDiff = diffPackageJson(basePkg, jsOnlyPkg)
    assert.deepEqual(jsDiff.nativeDepChanges, [])
    assert.deepEqual(jsDiff.jsDepChanges, ["date-fns"])
    assert.equal(jsDiff.reanimatedConfigChanged, false)

    const jsClass = classifyChanges(
      ["mobile/package.json", "pnpm-lock.yaml"],
      jsDiff,
    )
    assert.equal(jsClass.tier, "deps")
    assert.equal(jsClass.needsInstall, true)

    const nativePkg = JSON.stringify({
      dependencies: {
        "date-fns": "^4.4.0",
        "expo-camera": "~58.1.0",
        "react-native-reanimated": "4.7.1",
      },
      reanimated: {
        staticFeatureFlags: { ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS: true },
      },
    })

    const nativeDiff = diffPackageJson(basePkg, nativePkg)
    assert.deepEqual(nativeDiff.nativeDepChanges, ["expo-camera"])
    const nativeClass = classifyChanges(
      ["mobile/package.json", "pnpm-lock.yaml"],
      nativeDiff,
    )
    assert.equal(nativeClass.tier, "native")
    assert.equal(nativeClass.needsInstall, true)
    assert.match(nativeClass.triggers[0], /expo-camera/)

    const reanimatedFlagPkg = JSON.stringify({
      dependencies: {
        "date-fns": "^4.4.0",
        "expo-camera": "~58.0.0",
        "react-native-reanimated": "4.7.1",
      },
      reanimated: {
        staticFeatureFlags: { ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS: false },
      },
    })
    const reanimatedDiff = diffPackageJson(basePkg, reanimatedFlagPkg)
    assert.equal(reanimatedDiff.reanimatedConfigChanged, true)
    const reanimatedClass = classifyChanges(
      ["mobile/package.json"],
      reanimatedDiff,
    )
    assert.equal(reanimatedClass.tier, "native")
  })

  it("classifies Tier 3 native files while ignoring plugin tests and fixtures", () => {
    assert.equal(classifyChanges(["mobile/app.config.ts"]).tier, "native")
    assert.equal(
      classifyChanges(["mobile/plugins/with-android-notifications.js"]).tier,
      "native",
    )
    assert.equal(
      classifyChanges(["mobile/modules/compose-semantics/android/build.gradle"])
        .tier,
      "native",
    )
    assert.equal(
      classifyChanges(["mobile/assets/images/splash-icon.png"]).tier,
      "native",
    )
    assert.equal(classifyChanges(["mobile/locales/ios-fr.json"]).tier, "native")

    // Plugin tests & fixtures should not force a native rebuild
    assert.equal(
      classifyChanges([
        "mobile/plugins/with-android-notifications.test.js",
        "mobile/plugins/__fixtures__/sdk58/MainActivity.kt",
      ]).tier,
      "meta",
    )

    assert.equal(isLikelyNativePackage("expo-sqlite"), true)
    assert.equal(
      isLikelyNativePackage("@react-native-firebase/messaging"),
      true,
    )
    assert.equal(isLikelyNativePackage("expo-router"), false)
    assert.equal(isLikelyNativePackage("i18next"), false)
  })
})

describe("evaluateGitState (dirty-tree & branch safety)", () => {
  it("pauses on tracked edits but does not block on untracked files alone", () => {
    const dirtyTracked = evaluateGitState({
      porcelain: " M mobile/src/app/index.tsx\n?? notes.txt\n",
      currentBranch: "main",
      targetBranch: "main",
      localSha: "aaaa111",
      remoteSha: "bbbb222",
      isAncestor: true,
      ahead: 0,
      behind: 3,
    })
    assert.equal(dirtyTracked.action, "pause-dirty")
    assert.equal(dirtyTracked.dirtyCount, 1)
    assert.equal(dirtyTracked.untrackedCount, 1)

    const untrackedOnly = evaluateGitState({
      porcelain: "?? docs/investigations/scratch/\n",
      currentBranch: "main",
      targetBranch: "main",
      localSha: "aaaa111",
      remoteSha: "bbbb222",
      isAncestor: true,
      ahead: 0,
      behind: 1,
    })
    assert.equal(untrackedOnly.action, "pull-ff")
    assert.equal(untrackedOnly.untrackedCount, 1)
  })

  it("pauses when checked out on a different branch", () => {
    const state = evaluateGitState({
      porcelain: "",
      currentBranch: "feat/my-work",
      targetBranch: "main",
      localSha: "aaaa111",
      remoteSha: "bbbb222",
      isAncestor: true,
    })
    assert.equal(state.action, "pause-wrong-branch")
    assert.equal(state.currentBranch, "feat/my-work")
  })

  it("fast-forwards cleanly when clean, on branch, and behind origin/main", () => {
    const state = evaluateGitState({
      porcelain: "",
      currentBranch: "main",
      targetBranch: "main",
      localSha: "aaaa111",
      remoteSha: "bbbb222",
      isAncestor: true,
      ahead: 0,
      behind: 2,
    })
    assert.equal(state.action, "pull-ff")
  })

  it("reports up-to-date, ahead, and diverged safely", () => {
    assert.equal(
      evaluateGitState({
        porcelain: "",
        currentBranch: "main",
        targetBranch: "main",
        localSha: "aaaa111",
        remoteSha: "aaaa111",
        isAncestor: true,
      }).action,
      "up-to-date",
    )

    assert.equal(
      evaluateGitState({
        porcelain: "",
        currentBranch: "main",
        targetBranch: "main",
        localSha: "cccc333",
        remoteSha: "aaaa111",
        isAncestor: false,
        ahead: 1,
        behind: 0,
      }).action,
      "pause-ahead",
    )

    assert.equal(
      evaluateGitState({
        porcelain: "",
        currentBranch: "main",
        targetBranch: "main",
        localSha: "cccc333",
        remoteSha: "bbbb222",
        isAncestor: false,
        ahead: 1,
        behind: 2,
      }).action,
      "pause-diverged",
    )
  })
})

describe("Android & iOS device selection + emulator launch", () => {
  it("parses adb devices -l output and selects connected devices or preferred AVD", () => {
    const parsed = parseAdbDevices(`List of devices attached
emulator-5554          device product:sdk_gphone64_x86_64 model:sdk_gphone64_x86_64 device:emu64xa transport_id:1
R5CT1234ABC            device usb:1-2 product:dm1q model:SM_S911B device:dm1q transport_id:2
deadbeef               offline transport_id:3
`)
    assert.equal(parsed.length, 3)
    assert.equal(parsed[0].isEmulator, true)
    assert.equal(parsed[1].isEmulator, false)
    assert.equal(parsed[1].model, "SM_S911B")

    // Prefers physical device when both physical & emulator are attached
    const chosen = selectAndroidTarget({
      devices: parsed,
      avds: ["timecalendar_notifications_api35"],
    })
    assert.equal(chosen.mode, "use-device")
    assert.equal(chosen.device.serial, "R5CT1234ABC")

    // Picks timecalendar API 35 AVD when no devices are attached
    const booted = selectAndroidTarget({
      devices: [],
      avds: ["timecalendar_legacy_api32", "timecalendar_notifications_api35"],
    })
    assert.equal(booted.mode, "boot-emulator")
    assert.equal(booted.avd, "timecalendar_notifications_api35")

    assert.equal(
      pickPreferredAvd(["pixel_8", "timecalendar_dev"], undefined, undefined),
      "timecalendar_dev",
    )
    assert.equal(
      pickPreferredAvd(
        ["Pixel_8_API_35", "Pixel_9_API_37"],
        undefined,
        undefined,
      ),
      "Pixel_9_API_37",
    )
  })

  it("prefers Windows emulator.exe on WSL2 when Windows AVDs exist and strips Linux SDK env", () => {
    const winPreferred = chooseEmulatorBackend({
      isWsl: true,
      headless: false,
      forceWslEmulator: false,
      windowsEmulator: "/mnt/c/Android/Sdk/emulator/emulator.exe",
      windowsAvds: ["Pixel_9_API_37"],
      localEmulator: "/home/runner/Android/Sdk/emulator/emulator",
      localAvds: ["timecalendar_notifications_api35"],
    })
    assert.equal(winPreferred.backend, "windows")
    assert.deepEqual(winPreferred.avds, ["Pixel_9_API_37"])

    // Falls back to WSL Linux emulator when --wsl-emulator, --headless, or no Windows AVDs
    assert.equal(
      chooseEmulatorBackend({
        isWsl: true,
        headless: true,
        windowsEmulator: "/mnt/c/Android/Sdk/emulator/emulator.exe",
        windowsAvds: ["Pixel_9_API_37"],
        localAvds: ["timecalendar_notifications_api35"],
      }).backend,
      "local",
    )
    assert.equal(
      chooseEmulatorBackend({
        isWsl: true,
        forceWslEmulator: true,
        windowsEmulator: "/mnt/c/Android/Sdk/emulator/emulator.exe",
        windowsAvds: ["Pixel_9_API_37"],
        localAvds: ["timecalendar_notifications_api35"],
      }).backend,
      "local",
    )
    assert.equal(
      chooseEmulatorBackend({
        isWsl: true,
        windowsEmulator: "/mnt/c/Android/Sdk/emulator/emulator.exe",
        windowsAvds: [],
        localAvds: ["timecalendar_notifications_api35"],
      }).backend,
      "local",
    )
    // Explicitly requesting a WSL-only AVD picks local backend
    assert.equal(
      chooseEmulatorBackend({
        isWsl: true,
        windowsEmulator: "/mnt/c/Android/Sdk/emulator/emulator.exe",
        windowsAvds: ["Pixel_9_API_37"],
        localAvds: ["timecalendar_notifications_api35"],
        requestedAvd: "timecalendar_notifications_api35",
      }).backend,
      "local",
    )

    const winEnv = buildWindowsProcessEnv({
      PATH: "/usr/bin",
      ANDROID_HOME: "/home/runner/Android/Sdk",
      ANDROID_SDK_ROOT: "/home/runner/Android/Sdk",
      WSLENV: "ANDROID_HOME/p",
      DISPLAY: ":0",
    })
    assert.equal(winEnv.ANDROID_HOME, undefined)
    assert.equal(winEnv.ANDROID_SDK_ROOT, undefined)
    assert.equal(winEnv.WSLENV, undefined)
    assert.equal(winEnv.DISPLAY, undefined)
    assert.equal(winEnv.PATH, "/usr/bin")

    const winLaunch = resolveWindowsEmulatorLaunch({ avd: "Pixel_9_API_37" })
    assert.deepEqual(winLaunch.args, [
      "-avd",
      "Pixel_9_API_37",
      "-no-boot-anim",
      "-no-snapshot-save",
    ])
    assert.equal(winLaunch.gpuMode, "native-auto")
  })

  it("resolves WSLg GUI vs headless emulator arguments cleanly", () => {
    const wslGui = resolveEmulatorLaunch({
      avd: "timecalendar_notifications_api35",
      platform: "linux",
      isWsl: true,
      env: {},
      hasWslgDisplay: true,
      hasWaylandSocket: true,
      headless: false,
    })
    assert.equal(wslGui.headless, false)
    assert.equal(wslGui.extraEnv.DISPLAY, ":0")
    assert.equal(wslGui.extraEnv.WAYLAND_DISPLAY, "wayland-0")
    assert.ok(!wslGui.args.includes("-no-window"))
    assert.equal(wslGui.gpuMode, "auto")

    const headlessLinux = resolveEmulatorLaunch({
      avd: "timecalendar_notifications_api35",
      platform: "linux",
      isWsl: false,
      env: {},
      hasWslgDisplay: false,
      headless: false,
    })
    assert.equal(headlessLinux.headless, true)
    assert.ok(headlessLinux.args.includes("-no-window"))
    assert.equal(headlessLinux.gpuMode, "swiftshader_indirect")
  })

  it("selects booted or newest available iPhone Simulator from simctl JSON", () => {
    const simJson = JSON.stringify({
      devices: {
        "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [
          {
            udid: "1111",
            name: "iPhone 16",
            state: "Shutdown",
            isAvailable: true,
          },
          {
            udid: "2222",
            name: "iPhone SE (3rd generation)",
            state: "Shutdown",
            isAvailable: true,
          },
        ],
        "com.apple.CoreSimulator.SimRuntime.iOS-26-0": [
          {
            udid: "3333",
            name: "iPhone 17",
            state: "Booted",
            isAvailable: true,
          },
        ],
      },
    })

    assert.equal(selectIosSimulator(simJson)?.udid, "3333")
    assert.equal(selectIosSimulator(simJson, "iPhone 16")?.udid, "1111")
    assert.equal(
      selectIosSimulator(simJson, "2222")?.name,
      "iPhone SE (3rd generation)",
    )
  })
})

describe("Network URLs & native hash persistence", () => {
  it("categorizes LAN vs Tailscale CGNAT addresses and builds dev-client URL", () => {
    const res = resolveNetworkAddresses({
      lo: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
      docker0: [{ address: "172.17.0.1", family: "IPv4", internal: false }],
      "br-a1b2c3": [{ address: "172.19.0.1", family: "IPv4", internal: false }],
      eth0: [{ address: "192.168.1.50", family: "IPv4", internal: false }],
      tailscale0: [
        { address: "100.80.12.34", family: "IPv4", internal: false },
      ],
    })
    assert.equal(res.primary, "192.168.1.50")
    assert.deepEqual(res.lan, ["192.168.1.50"])
    assert.deepEqual(res.tailscale, ["100.80.12.34"])

    const url = buildDevClientUrl("192.168.1.50", 8081)
    assert.equal(
      url,
      `${APP_SCHEME}://expo-development-client/?url=http%3A%2F%2F192.168.1.50%3A8081`,
    )
  })

  it("parses fingerprint JSON and persists per-target hashes", () => {
    assert.equal(
      parseFingerprintOutput('Some warning\n{"hash":"abcdef0123456789"}\n'),
      "abcdef0123456789",
    )
    assert.throws(() => parseFingerprintOutput("not json"), /JSON/)

    const h1 = computeFallbackNativeHash([
      { path: "a.ts", content: Buffer.from("one") },
      { path: "b.ts", content: Buffer.from("two") },
    ])
    const h2 = computeFallbackNativeHash([
      { path: "b.ts", content: Buffer.from("two") },
      { path: "a.ts", content: Buffer.from("one") },
    ])
    assert.equal(h1, h2)

    const dir = mkdtempSync(join(tmpdir(), "playtest-hash-"))
    try {
      const file = join(dir, ".expo", "playtest-native-hash")
      assert.deepEqual(readNativeHashRecord(file), {})
      writeNativeHashRecord(file, "android:emu:x86_64", "deadbeef1234")
      writeNativeHashRecord(file, "ios:sim-1", "cafebabe5678")
      const loaded = readNativeHashRecord(file)
      assert.equal(loaded["android:emu:x86_64"].hash, "deadbeef1234")
      assert.equal(loaded["ios:sim-1"].hash, "cafebabe5678")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
