#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process"
import {
  accessSync,
  constants as fsConstants,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs"
import { createConnection } from "node:net"
import { homedir, networkInterfaces, release } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import {
  APP_ID,
  buildDevClientUrl,
  buildWindowsProcessEnv,
  chooseEmulatorBackend,
  classifyChanges,
  computeFallbackNativeHash,
  diffPackageJson,
  evaluateGitState,
  formatUsage,
  parseAdbDevices,
  parseArgs,
  parseFingerprintOutput,
  readNativeHashRecord,
  resolveEmulatorLaunch,
  resolveNetworkAddresses,
  resolveWindowsEmulatorLaunch,
  selectAndroidTarget,
  selectIosSimulator,
  writeNativeHashRecord,
} from "./playtest-lib.mjs"

const scriptDir = dirname(fileURLToPath(import.meta.url))
const mobileDir = resolve(scriptDir, "..")
const repoRoot = resolve(mobileDir, "..")
const nativeHashPath = join(mobileDir, ".expo", "playtest-native-hash")

const useColor =
  Boolean(process.stdout.isTTY) &&
  process.env.NO_COLOR === undefined &&
  process.env.TERM !== "dumb"

const ansi = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text)
const bold = (text) => ansi("1", text)
const dim = (text) => ansi("2", text)
const cyan = (text) => ansi("36", text)
const green = (text) => ansi("32", text)
const yellow = (text) => ansi("33", text)
const red = (text) => ansi("31", text)

function timestamp() {
  return new Date().toTimeString().slice(0, 8)
}

function logInfo(msg) {
  console.log(`${dim(`[${timestamp()}]`)} ${cyan("[playtest]")} ${msg}`)
}

function logSuccess(msg) {
  console.log(`${dim(`[${timestamp()}]`)} ${green("[playtest]")} ${msg}`)
}

function logWarn(msg) {
  console.warn(`${dim(`[${timestamp()}]`)} ${yellow("[playtest]")} ${msg}`)
}

function logError(msg) {
  console.error(`${dim(`[${timestamp()}]`)} ${red("[playtest]")} ${msg}`)
}

function logBanner(title, lines = []) {
  const bar = "─".repeat(60)
  console.log(`\n${cyan(bar)}`)
  console.log(`${bold(cyan(`  ${title}`))}`)
  for (const line of lines) {
    console.log(`  ${line}`)
  }
  console.log(`${cyan(bar)}\n`)
}

// --- Process tracking & clean shutdown ---------------------------------------

const activeChildren = new Set()
let metroProcess = null
let metroExpectedExit = false
let spawnedEmulator = null // { child, serial, toolchain }
let shuttingDown = false
let wakeWaiter = null
let rawModeEnabled = false

function trackChild(child) {
  activeChildren.add(child)
  const remove = () => activeChildren.delete(child)
  child.once("exit", remove)
  child.once("error", remove)
  return child
}

function sleepInterruptible(ms) {
  return new Promise((done) => {
    const timer = setTimeout(() => {
      wakeWaiter = null
      done("timeout")
    }, ms)
    wakeWaiter = (reason) => {
      clearTimeout(timer)
      wakeWaiter = null
      done(reason)
    }
  })
}

function wakeLoop(reason = "manual") {
  if (wakeWaiter) wakeWaiter(reason)
}

function runSync(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 30_000,
    ...options,
  })
  return {
    status: result.status ?? (result.error ? 1 : 0),
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error,
  }
}

function runStreaming(command, args, options = {}) {
  return new Promise((done, fail) => {
    const child = trackChild(
      spawn(command, args, {
        stdio: "inherit",
        ...options,
      }),
    )
    child.once("error", fail)
    child.once("exit", (code, signal) => {
      if (code === 0) done()
      else {
        fail(
          new Error(
            `${command} ${args.join(" ")} failed (${signal ? `signal ${signal}` : `exit ${code}`})`,
          ),
        )
      }
    })
  })
}

function restoreTerminal() {
  if (rawModeEnabled && process.stdin.isTTY) {
    try {
      process.stdin.setRawMode(false)
    } catch {
      // Ignore terminal restore errors during shutdown.
    }
    rawModeEnabled = false
  }
  if (process.stdin.isTTY) {
    process.stdin.pause()
  }
}

async function stopMetro() {
  if (!metroProcess) return
  const proc = metroProcess
  metroExpectedExit = true
  metroProcess = null
  if (proc.exitCode !== null) return

  await new Promise((done) => {
    const forceTimer = setTimeout(() => {
      try {
        proc.kill("SIGKILL")
      } catch {
        // Already exited.
      }
      done()
    }, 5000)
    proc.once("exit", () => {
      clearTimeout(forceTimer)
      done()
    })
    try {
      proc.kill("SIGTERM")
    } catch {
      clearTimeout(forceTimer)
      done()
    }
  })
}

async function cleanup(options = {}) {
  if (shuttingDown) return
  shuttingDown = true
  wakeLoop("shutdown")
  restoreTerminal()

  logInfo("Shutting down playtest session...")

  await stopMetro()

  if (spawnedEmulator && !options.keepEmulator) {
    const { child, serial, toolchain } = spawnedEmulator
    spawnedEmulator = null
    logInfo(
      `Stopping emulator${serial ? ` (${serial})` : ""} started by this session...`,
    )
    if (serial && toolchain?.adb) {
      runSync(toolchain.adb, ["-s", serial, "emu", "kill"], {
        env: toolchain.env,
        timeout: 8000,
      })
    }
    if (child && child.exitCode === null) {
      try {
        child.kill("SIGTERM")
      } catch {
        // Already stopped.
      }
    }
  } else if (spawnedEmulator && options.keepEmulator) {
    logInfo("Leaving emulator running (--keep-emulator).")
  }

  for (const child of [...activeChildren]) {
    if (child.exitCode === null) {
      try {
        child.kill("SIGTERM")
      } catch {
        // Ignore already-dead processes.
      }
    }
  }
}

// --- Environment & Toolchain -------------------------------------------------

function isWslHost() {
  return (
    process.platform === "linux" &&
    (Boolean(process.env.WSL_DISTRO_NAME) ||
      release().toLowerCase().includes("microsoft"))
  )
}

function buildExpoEnv(options, extra = {}) {
  const env = {
    ...process.env,
    APP_VARIANT: "development",
    BACKEND_ENVIRONMENT_CAPABILITY: "development",
    ...extra,
  }
  if (options.apiUrl) {
    env.EXPO_PUBLIC_API_URL = options.apiUrl
  }
  // Never let CI=true disable Metro watch mode & Fast Refresh.
  delete env.CI
  return env
}

function resolveAndroidToolchain(options) {
  const sdkCandidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    join(homedir(), "Android", "Sdk"),
    join(homedir(), "Library", "Android", "sdk"),
  ].filter(Boolean)

  const sdkRoot = sdkCandidates.find((dir) => existsSync(dir)) ?? null

  const adbFromSdk = sdkRoot ? join(sdkRoot, "platform-tools", "adb") : null
  const emuFromSdk = sdkRoot ? join(sdkRoot, "emulator", "emulator") : null

  const adb = adbFromSdk && existsSync(adbFromSdk) ? adbFromSdk : "adb"
  const emulator =
    emuFromSdk && existsSync(emuFromSdk) ? emuFromSdk : "emulator"

  const extraPaths = []
  if (sdkRoot) {
    const emuDir = join(sdkRoot, "emulator")
    const ptDir = join(sdkRoot, "platform-tools")
    if (existsSync(emuDir)) extraPaths.push(emuDir)
    if (existsSync(ptDir)) extraPaths.push(ptDir)
  }

  const env = buildExpoEnv(options, {
    ...(sdkRoot ? { ANDROID_HOME: sdkRoot, ANDROID_SDK_ROOT: sdkRoot } : {}),
    PATH: [...extraPaths, process.env.PATH ?? ""].filter(Boolean).join(":"),
  })

  return { sdkRoot, adb, emulator, env }
}

function hasExecutable(cmd, env) {
  if (cmd.includes("/")) return existsSync(cmd)
  const check = runSync("which", [cmd], { env, timeout: 5000 })
  return check.status === 0
}

function hasKvmAccess() {
  if (process.platform !== "linux") return true
  try {
    accessSync("/dev/kvm", fsConstants.R_OK | fsConstants.W_OK)
    return true
  } catch {
    return false
  }
}

// --- Native Fingerprint & Hash Persistence -----------------------------------

function collectFallbackNativeEntries() {
  const entries = []
  const addFile = (absPath, relPath) => {
    if (!existsSync(absPath)) return
    const st = statSync(absPath)
    if (!st.isFile()) return
    entries.push({ path: relPath, content: readFileSync(absPath) })
  }

  const walk = (absDir, relPrefix, filterFn) => {
    if (!existsSync(absDir)) return
    for (const item of readdirSync(absDir, { withFileTypes: true })) {
      const abs = join(absDir, item.name)
      const rel = `${relPrefix}/${item.name}`
      if (item.isDirectory()) {
        if (
          item.name === "__fixtures__" ||
          item.name === "node_modules" ||
          item.name === "build"
        ) {
          continue
        }
        walk(abs, rel, filterFn)
      } else if (item.isFile() && (!filterFn || filterFn(rel))) {
        addFile(abs, rel)
      }
    }
  }

  addFile(join(mobileDir, "app.config.ts"), "app.config.ts")
  addFile(join(mobileDir, "app.config.js"), "app.config.js")
  addFile(join(mobileDir, "app.json"), "app.json")
  addFile(join(mobileDir, "package.json"), "package.json")
  walk(
    join(mobileDir, "plugins"),
    "plugins",
    (p) => !/\.test\.[cm]?[jt]sx?$/.test(p) && !p.endsWith(".md"),
  )
  walk(
    join(mobileDir, "modules"),
    "modules",
    (p) => !/\.test\.[cm]?[jt]sx?$/.test(p) && !p.endsWith(".md"),
  )
  walk(join(mobileDir, "firebase"), "firebase", (p) => !p.endsWith(".md"))
  walk(join(mobileDir, "locales"), "locales")
  walk(join(mobileDir, "assets", "images"), "assets/images", (p) =>
    /(icon|splash)/i.test(p),
  )

  return entries
}

function computeNativeFingerprint(platform, options, extraEnv = {}) {
  const expoUpdatesBin = join(mobileDir, "node_modules", ".bin", "expo-updates")
  if (existsSync(expoUpdatesBin)) {
    const result = runSync(
      expoUpdatesBin,
      ["fingerprint:generate", "--platform", platform],
      {
        cwd: mobileDir,
        env: buildExpoEnv(options, extraEnv),
        maxBuffer: 64 * 1024 * 1024,
        timeout: 60_000,
      },
    )
    if (result.status === 0) {
      try {
        return {
          hash: parseFingerprintOutput(result.stdout),
          source: "expo-fingerprint",
        }
      } catch {
        // Fall through to deterministic file hash.
      }
    }
  }

  return {
    hash: computeFallbackNativeHash(collectFallbackNativeEntries()),
    source: "file-hash",
  }
}

// --- Dependency installation -------------------------------------------------

async function ensureDependenciesInstalled(options, { force = false } = {}) {
  const expoBin = join(mobileDir, "node_modules", ".bin", "expo")
  if (!force && existsSync(expoBin)) return
  logInfo(
    "Installing workspace dependencies (pnpm install --frozen-lockfile)...",
  )
  await runStreaming("pnpm", ["install", "--frozen-lockfile"], {
    cwd: repoRoot,
    env: buildExpoEnv(options),
  })
}

// --- Metro Lifecycle & Reload ------------------------------------------------

async function waitForMetroReady(port, proc, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (shuttingDown) throw new Error("Interrupted while waiting for Metro")
    if (proc.exitCode !== null) {
      throw new Error(`Metro exited early with code ${proc.exitCode}`)
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/status`, {
        signal: AbortSignal.timeout(2000),
      })
      const text = await response.text()
      if (text.includes("running")) return
    } catch {
      // Metro not listening yet.
    }
    await sleepInterruptible(600)
  }
  throw new Error(
    `Metro did not become ready on port ${port} within ${timeoutMs / 1000}s`,
  )
}

async function startMetro(
  options,
  { clearCache = false, lanHost = null } = {},
) {
  await stopMetro()
  await ensureDependenciesInstalled(options)

  const expoBin = join(mobileDir, "node_modules", ".bin", "expo")
  const args = [
    "start",
    "--dev-client",
    "--port",
    String(options.port),
    "--host",
    options.host,
  ]
  if (clearCache) args.push("--clear")

  const extraEnv = {}
  if (
    options.target === "metro" &&
    options.host === "lan" &&
    lanHost &&
    !process.env.REACT_NATIVE_PACKAGER_HOSTNAME
  ) {
    extraEnv.REACT_NATIVE_PACKAGER_HOSTNAME = lanHost
  }

  logInfo(
    `Starting Metro on port ${options.port} (host=${options.host}${clearCache ? ", --clear" : ""})...`,
  )

  metroExpectedExit = false
  const proc = trackChild(
    spawn(expoBin, args, {
      cwd: mobileDir,
      env: buildExpoEnv(options, extraEnv),
      stdio: ["ignore", "inherit", "inherit"],
    }),
  )
  metroProcess = proc

  proc.once("exit", (code, signal) => {
    if (metroProcess === proc) metroProcess = null
    if (!metroExpectedExit && !shuttingDown) {
      logError(
        `Metro exited unexpectedly (${signal ? `signal ${signal}` : `code ${code}`}).`,
      )
      wakeLoop("metro-exited")
    }
  })

  await waitForMetroReady(options.port, proc)
  logSuccess(`Metro ready at http://localhost:${options.port}`)
  return proc
}

async function broadcastMetroReload(port) {
  if (typeof WebSocket !== "function") return false
  return new Promise((done) => {
    let settled = false
    const finish = (ok) => {
      if (settled) return
      settled = true
      done(ok)
    }

    const ws = new WebSocket(`ws://127.0.0.1:${port}/message`)
    const timer = setTimeout(() => {
      try {
        ws.close()
      } catch {
        // Ignore.
      }
      finish(false)
    }, 3000)

    ws.addEventListener("open", () => {
      try {
        ws.send(JSON.stringify({ version: 2, method: "reload" }))
        setTimeout(() => {
          clearTimeout(timer)
          try {
            ws.close()
          } catch {
            // Ignore.
          }
          finish(true)
        }, 150)
      } catch {
        clearTimeout(timer)
        finish(false)
      }
    })
    ws.addEventListener("error", () => {
      clearTimeout(timer)
      finish(false)
    })
  })
}

// --- Android Target ----------------------------------------------------------

let adbServerEnsured = false

function isTcpPortOpen(host, port, timeoutMs = 400) {
  return new Promise((done) => {
    const socket = createConnection({ host, port })
    let settled = false
    const finish = (open) => {
      if (settled) return
      settled = true
      socket.destroy()
      done(open)
    }
    socket.setTimeout(timeoutMs)
    socket.once("connect", () => finish(true))
    socket.once("timeout", () => finish(false))
    socket.once("error", () => finish(false))
  })
}

async function ensureAdbServer(toolchain) {
  if (adbServerEnsured) return
  const adbPort = Number(toolchain.env.ANDROID_ADB_SERVER_PORT) || 5037
  if (await isTcpPortOpen("127.0.0.1", adbPort)) {
    adbServerEnsured = true
    return
  }

  // Launch `adb nodaemon server` directly (detached, stdio ignored) instead of
  // `adb start-server`: Android platform-tools 37.x `adb start-server` hangs
  // indefinitely on WSL2 mirrored networking during its localhost fork-server
  // handshake, whereas direct `nodaemon server` binds 127.0.0.1:<port> in ~50ms.
  const child = spawn(
    toolchain.adb,
    ["-P", String(adbPort), "nodaemon", "server"],
    {
      env: toolchain.env,
      detached: true,
      stdio: "ignore",
    },
  )
  child.unref()

  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    if (await isTcpPortOpen("127.0.0.1", adbPort, 300)) {
      adbServerEnsured = true
      return
    }
    await sleepInterruptible(100)
  }
  throw new Error(
    `Could not start adb server on 127.0.0.1:${adbPort} within 5s.`,
  )
}

async function listAndroidDevices(toolchain) {
  await ensureAdbServer(toolchain)
  const res = runSync(toolchain.adb, ["devices", "-l"], {
    env: toolchain.env,
    timeout: 15_000,
  })
  if (res.status !== 0) {
    throw new Error(
      `adb devices failed: ${res.stderr || res.stdout || res.error?.message}`,
    )
  }
  return parseAdbDevices(res.stdout)
}

function listAndroidAvds(toolchain) {
  if (!hasExecutable(toolchain.emulator, toolchain.env)) return []
  const res = runSync(toolchain.emulator, ["-list-avds"], {
    env: toolchain.env,
    timeout: 10_000,
  })
  if (res.status !== 0) return []
  return res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

const SKIPPED_WINDOWS_USER_DIRS = new Set([
  "Public",
  "Default",
  "Default User",
  "All Users",
])

function findWindowsEmulator() {
  if (!isWslHost()) return null
  if (
    process.env.PLAYTEST_WINDOWS_EMULATOR &&
    existsSync(process.env.PLAYTEST_WINDOWS_EMULATOR)
  ) {
    return process.env.PLAYTEST_WINDOWS_EMULATOR
  }

  const candidates = []
  const usersDir = "/mnt/c/Users"
  if (existsSync(usersDir)) {
    try {
      for (const entry of readdirSync(usersDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || SKIPPED_WINDOWS_USER_DIRS.has(entry.name)) {
          continue
        }
        candidates.push(
          join(
            usersDir,
            entry.name,
            "AppData",
            "Local",
            "Android",
            "Sdk",
            "emulator",
            "emulator.exe",
          ),
        )
      }
    } catch {
      // Ignore permission errors on /mnt/c/Users.
    }
  }
  candidates.push("/mnt/c/Android/Sdk/emulator/emulator.exe")

  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

function listWindowsAvds(windowsEmulator) {
  if (!windowsEmulator || !existsSync(windowsEmulator)) return []
  const res = runSync(windowsEmulator, ["-list-avds"], {
    env: buildWindowsProcessEnv(process.env),
    timeout: 10_000,
  })
  if (res.status !== 0) return []
  return res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function resolveAndroidBackend(options, toolchain) {
  const isWsl = isWslHost()
  const localAvds = listAndroidAvds(toolchain)
  const windowsEmulator = isWsl ? findWindowsEmulator() : null
  const windowsAvds = windowsEmulator ? listWindowsAvds(windowsEmulator) : []
  const chosen = chooseEmulatorBackend({
    isWsl,
    headless: options.headless,
    forceWslEmulator: options.wslEmulator,
    windowsEmulator,
    windowsAvds,
    localEmulator: toolchain.emulator,
    localAvds,
    requestedAvd: options.avd,
  })
  return { ...chosen, windowsEmulator, windowsAvds, localAvds }
}

function getRunningEmulatorAvds(toolchain, devices) {
  const map = {}
  for (const dev of devices) {
    if (!dev.isEmulator || dev.state !== "device") continue
    const res = runSync(
      toolchain.adb,
      ["-s", dev.serial, "emu", "avd", "name"],
      {
        env: toolchain.env,
        timeout: 5000,
      },
    )
    if (res.status === 0) {
      const name = res.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line && line !== "OK")
      if (name) map[dev.serial] = name
    }
  }
  return map
}

async function waitForAndroidBoot(toolchain, serial, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (shuttingDown)
      throw new Error("Interrupted while waiting for Android boot")
    const res = runSync(
      toolchain.adb,
      ["-s", serial, "shell", "getprop", "sys.boot_completed"],
      { env: toolchain.env, timeout: 8000 },
    )
    if (res.status === 0 && res.stdout.trim() === "1") {
      return
    }
    await sleepInterruptible(1500)
  }
  throw new Error(
    `Android device ${serial} did not finish booting within ${timeoutMs / 1000}s`,
  )
}

async function ensureAndroidDevice(options, toolchain) {
  if (!hasExecutable(toolchain.adb, toolchain.env)) {
    throw new Error(
      "adb not found. Install Android SDK platform-tools or set ANDROID_HOME.",
    )
  }

  const devices = await listAndroidDevices(toolchain)
  const backendInfo = resolveAndroidBackend(options, toolchain)
  const emulatorAvdBySerial = getRunningEmulatorAvds(toolchain, devices)
  const selection = selectAndroidTarget({
    devices,
    avds: backendInfo.avds,
    requestedSerial: options.serial,
    requestedAvd: options.avd,
    envAvd: process.env.PLAYTEST_ANDROID_AVD,
    emulatorAvdBySerial,
  })

  if (selection.mode === "error") {
    throw new Error(selection.message)
  }

  let serial
  let isEmulator
  if (selection.mode === "use-device") {
    serial = selection.device.serial
    isEmulator = selection.device.isEmulator
    logSuccess(
      `Using connected Android ${isEmulator ? "emulator" : "device"}: ${bold(serial)}${
        selection.device.model ? ` (${selection.device.model})` : ""
      }`,
    )
  } else {
    const isWindowsBackend = backendInfo.backend === "windows"
    const emuBin = backendInfo.emulator
    if (!hasExecutable(emuBin, toolchain.env)) {
      throw new Error(
        `Android emulator binary not found (checked ${emuBin}). Install the Android Emulator SDK component.`,
      )
    }
    const isWsl = isWslHost()
    let launchArgs
    let launchEnv
    let launchHeadless = false

    if (isWindowsBackend) {
      const winLaunch = resolveWindowsEmulatorLaunch({
        avd: selection.avd,
        gpuOverride: process.env.PLAYTEST_EMULATOR_GPU,
      })
      launchArgs = winLaunch.args
      launchEnv = buildWindowsProcessEnv(process.env)
      logInfo(
        `Booting Windows Android AVD ${bold(selection.avd)} (native Windows GPU/WHPX, gpu=${winLaunch.gpuMode})...`,
      )
    } else {
      if (!hasKvmAccess()) {
        logWarn(
          "/dev/kvm is not readable/writable — emulator boot may fail or be very slow.",
        )
      }
      const launch = resolveEmulatorLaunch({
        avd: selection.avd,
        platform: process.platform,
        isWsl,
        env: process.env,
        hasWslgDisplay:
          existsSync("/mnt/wslg") && existsSync("/tmp/.X11-unix/X0"),
        hasWaylandSocket: existsSync("/mnt/wslg/runtime-dir/wayland-0"),
        headless: options.headless,
        gpuOverride: process.env.PLAYTEST_EMULATOR_GPU,
      })
      launchArgs = launch.args
      launchEnv = { ...toolchain.env, ...launch.extraEnv }
      launchHeadless = launch.headless

      if (launch.headless) {
        logInfo(
          `Booting Android AVD ${bold(selection.avd)} (headless, gpu=${launch.gpuMode}) — attach with scrcpy or set DISPLAY to view.`,
        )
      } else {
        logInfo(
          `Booting Android AVD ${bold(selection.avd)} (GUI${
            launch.extraEnv.DISPLAY
              ? ` via WSLg ${launch.extraEnv.DISPLAY}`
              : ""
          }, gpu=${launch.gpuMode})...`,
        )
      }
    }

    const existingSerials = new Set(devices.map((d) => d.serial))
    let emuStderr = ""
    const emuChild = trackChild(
      spawn(emuBin, launchArgs, {
        env: launchEnv,
        stdio: ["ignore", "ignore", "pipe"],
      }),
    )
    emuChild.stderr.on("data", (chunk) => {
      emuStderr = (emuStderr + chunk.toString()).slice(-2000)
    })
    spawnedEmulator = { child: emuChild, serial: null, toolchain }

    // Wait for new emulator serial to appear in adb devices.
    const findStart = Date.now()
    const findDeadline = findStart + 90_000
    while (Date.now() < findDeadline) {
      if (shuttingDown) throw new Error("Interrupted while starting emulator")
      if (emuChild.exitCode !== null) {
        const hint =
          isWsl && !launchHeadless && !isWindowsBackend
            ? "\nHint: on WSL2 if GUI GPU fails, retry with PLAYTEST_EMULATOR_GPU=swiftshader_indirect or --headless."
            : ""
        throw new Error(
          `Android emulator exited immediately (code ${emuChild.exitCode}).\n${emuStderr.trim()}${hint}`,
        )
      }
      const current = await listAndroidDevices(toolchain)
      const added = current.find(
        (d) =>
          (d.isEmulator || /^127\.0\.0\.1:\d+$/.test(d.serial)) &&
          !existingSerials.has(d.serial) &&
          d.state !== "offline",
      )
      if (added) {
        serial = added.serial
        spawnedEmulator.serial = serial
        break
      }
      // On WSL2 + Windows emulator, if mirrored adb auto-discovery hasn't
      // picked up the emulator yet after a few seconds, explicitly connect to
      // any open local emulator adbd port (5555, 5557).
      if (isWindowsBackend && Date.now() - findStart > 5000) {
        for (const adbPort of [5555, 5557]) {
          if (await isTcpPortOpen("127.0.0.1", adbPort, 200)) {
            runSync(toolchain.adb, ["connect", `127.0.0.1:${adbPort}`], {
              env: toolchain.env,
              timeout: 5000,
            })
          }
        }
      }
      await sleepInterruptible(1500)
    }
    if (!serial) {
      throw new Error(
        "Timed out waiting for Android emulator to register with adb",
      )
    }

    isEmulator = true
    logInfo(`Waiting for ${serial} to finish booting...`)
    await waitForAndroidBoot(toolchain, serial)
    logSuccess(`Android emulator ${bold(serial)} is ready!`)
  }

  const abiRes = runSync(
    toolchain.adb,
    ["-s", serial, "shell", "getprop", "ro.product.cpu.abi"],
    { env: toolchain.env, timeout: 8000 },
  )
  const abi =
    abiRes.status === 0 && abiRes.stdout.trim()
      ? abiRes.stdout.trim()
      : isEmulator
        ? "x86_64"
        : "arm64-v8a"

  return { serial, isEmulator, abi }
}

function setupAndroidPortReverse(toolchain, serial, options) {
  const ports = [options.port]
  if (options.apiUrl) {
    try {
      const parsed = new URL(options.apiUrl)
      if (
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
        parsed.port
      ) {
        const apiPort = Number(parsed.port)
        if (Number.isInteger(apiPort) && !ports.includes(apiPort)) {
          ports.push(apiPort)
        }
      }
    } catch {
      // Ignore invalid URL here.
    }
  }
  for (const port of ports) {
    const res = runSync(
      toolchain.adb,
      ["-s", serial, "reverse", `tcp:${port}`, `tcp:${port}`],
      { env: toolchain.env, timeout: 10_000 },
    )
    if (res.status !== 0) {
      logWarn(
        `adb reverse tcp:${port} failed: ${(res.stderr || res.stdout).trim()}`,
      )
    }
  }
}

function isAndroidAppInstalled(toolchain, serial) {
  const res = runSync(
    toolchain.adb,
    ["-s", serial, "shell", "pm", "path", APP_ID],
    { env: toolchain.env, timeout: 10_000 },
  )
  return res.status === 0 && res.stdout.includes("package:")
}

async function buildAndInstallAndroid(
  options,
  toolchain,
  androidDevice,
  { cleanPrebuild = false, reason = "initial setup" } = {},
) {
  await ensureDependenciesInstalled(options)
  const hashKey = `android:${androidDevice.serial}:${androidDevice.abi}`
  const { hash, source } = computeNativeFingerprint(
    "android",
    options,
    toolchain.env,
  )

  logBanner(`Building Android dev client (${androidDevice.abi})`, [
    `Reason: ${reason}`,
    `Device: ${androidDevice.serial} (ABI: ${androidDevice.abi})`,
    `Fingerprint (${source}): ${hash.slice(0, 16)}`,
    `Gradle workers: ${options.gradleWorkers}`,
  ])

  const androidDir = join(mobileDir, "android")
  const needsClean = cleanPrebuild || !existsSync(androidDir)
  const prebuildArgs = [
    "exec",
    "expo",
    "prebuild",
    "--platform",
    "android",
    "--no-install",
  ]
  if (needsClean) prebuildArgs.push("--clean")

  logInfo(
    `Running expo prebuild (--platform android${needsClean ? " --clean" : ""})...`,
  )
  await runStreaming("pnpm", prebuildArgs, {
    cwd: mobileDir,
    env: toolchain.env,
  })

  const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew"
  const gradleArgs = [
    ":app:assembleDebug",
    `-PreactNativeArchitectures=${androidDevice.abi}`,
    `--max-workers=${options.gradleWorkers}`,
    "--console=plain",
  ]
  const gradleEnv = { ...toolchain.env }
  if (isWslHost()) {
    // WSL2 mirrored networking can stall Kotlin's loopback RMI daemon socket
    // (Net.connect0). In-process Kotlin compilation avoids RMI entirely and
    // cuts peak JVM memory usage; preferIPv4Stack guards plugin-phase daemons.
    gradleArgs.push(
      "-Pkotlin.compiler.execution.strategy=in-process",
      "-Djava.net.preferIPv4Stack=true",
    )
    gradleEnv.GRADLE_OPTS = [
      gradleEnv.GRADLE_OPTS,
      "-Djava.net.preferIPv4Stack=true",
    ]
      .filter(Boolean)
      .join(" ")
  }
  logInfo(
    `Compiling debug APK (-PreactNativeArchitectures=${androidDevice.abi}, --max-workers=${options.gradleWorkers})...`,
  )
  await runStreaming(gradlew, gradleArgs, {
    cwd: androidDir,
    env: gradleEnv,
  })

  const apkPath = join(
    androidDir,
    "app",
    "build",
    "outputs",
    "apk",
    "debug",
    "app-debug.apk",
  )
  if (!existsSync(apkPath)) {
    throw new Error(`Expected built APK at ${apkPath}, but file was not found`)
  }

  logInfo(`Installing ${APP_ID} on ${androidDevice.serial}...`)
  await runStreaming(
    toolchain.adb,
    ["-s", androidDevice.serial, "install", "-r", apkPath],
    {
      env: toolchain.env,
    },
  )

  writeNativeHashRecord(nativeHashPath, hashKey, hash)
  logSuccess("Android dev client installed and native hash saved.")
}

function openAndroidDevClient(toolchain, serial, options) {
  setupAndroidPortReverse(toolchain, serial, options)
  const url = buildDevClientUrl("localhost", options.port)
  const res = runSync(
    toolchain.adb,
    [
      "-s",
      serial,
      "shell",
      "am",
      "start",
      "-a",
      "android.intent.action.VIEW",
      "-d",
      url,
      APP_ID,
    ],
    { env: toolchain.env, timeout: 15_000 },
  )
  if (res.status !== 0) {
    logWarn(
      `Could not launch dev client URL automatically: ${(res.stderr || res.stdout).trim()}`,
    )
    return false
  }
  logSuccess(`Opened ${APP_ID} → http://localhost:${options.port}`)
  return true
}

// --- iOS Target --------------------------------------------------------------

function listIosSimulators() {
  const res = runSync(
    "xcrun",
    ["simctl", "list", "devices", "available", "-j"],
    {
      timeout: 15_000,
    },
  )
  if (res.status !== 0) {
    throw new Error(`xcrun simctl failed: ${res.stderr || res.stdout}`)
  }
  return res.stdout
}

function ensureIosSimulator(options) {
  if (process.platform !== "darwin") {
    throw new Error(
      "Local iOS Simulator requires macOS with Xcode. On Linux/WSL, use --target android or --target metro (to connect a physical iOS device over LAN/Tailscale).",
    )
  }

  const rawJson = listIosSimulators()
  const sim = selectIosSimulator(
    rawJson,
    options.device,
    process.env.PLAYTEST_IOS_SIMULATOR,
  )
  if (!sim) {
    throw new Error(
      options.device
        ? `No available iOS Simulator matching '${options.device}'. Run 'xcrun simctl list devices available' to inspect.`
        : "No available iOS Simulator found. Install an iOS runtime in Xcode.",
    )
  }

  if (sim.state !== "Booted") {
    logInfo(`Booting iOS Simulator ${bold(sim.name)} (${sim.udid})...`)
    const boot = runSync("xcrun", ["simctl", "boot", sim.udid], {
      timeout: 30_000,
    })
    if (
      boot.status !== 0 &&
      !boot.stderr.includes("Unable to boot device in current state: Booted")
    ) {
      throw new Error(
        `Failed to boot simulator ${sim.name}: ${boot.stderr || boot.stdout}`,
      )
    }
    runSync("xcrun", ["simctl", "bootstatus", sim.udid, "-b"], {
      timeout: 120_000,
    })
  }
  runSync("open", ["-a", "Simulator"], { timeout: 10_000 })
  logSuccess(`iOS Simulator ready: ${bold(sim.name)} (${sim.udid})`)
  return sim
}

function isIosAppInstalled(udid) {
  const res = runSync("xcrun", ["simctl", "get_app_container", udid, APP_ID], {
    timeout: 10_000,
  })
  return res.status === 0
}

async function buildAndInstallIos(
  options,
  simulator,
  { cleanPrebuild = false, reason = "initial setup" } = {},
) {
  await ensureDependenciesInstalled(options)
  const hashKey = `ios:${simulator.udid}`
  const { hash, source } = computeNativeFingerprint("ios", options)

  logBanner(`Building iOS dev client (${simulator.name})`, [
    `Reason: ${reason}`,
    `Simulator: ${simulator.name} (${simulator.udid})`,
    `Fingerprint (${source}): ${hash.slice(0, 16)}`,
  ])

  const env = buildExpoEnv(options, { NO_FLIPPER: "1" })
  if (cleanPrebuild) {
    logInfo("Running expo prebuild --platform ios --clean...")
    await runStreaming(
      "pnpm",
      ["exec", "expo", "prebuild", "--platform", "ios", "--clean"],
      {
        cwd: mobileDir,
        env,
      },
    )
  }

  logInfo(`Running expo run:ios --device ${simulator.udid} --no-bundler...`)
  await runStreaming(
    "pnpm",
    ["exec", "expo", "run:ios", "--device", simulator.udid, "--no-bundler"],
    {
      cwd: mobileDir,
      env,
    },
  )

  writeNativeHashRecord(nativeHashPath, hashKey, hash)
  logSuccess("iOS dev client installed and native hash saved.")
}

function openIosDevClient(udid, options) {
  const url = buildDevClientUrl("localhost", options.port)
  const res = runSync("xcrun", ["simctl", "openurl", udid, url], {
    timeout: 15_000,
  })
  if (res.status !== 0) {
    logWarn(
      `Could not open dev client URL on iOS: ${(res.stderr || res.stdout).trim()}`,
    )
    return false
  }
  logSuccess(
    `Opened ${APP_ID} on iOS Simulator → http://localhost:${options.port}`,
  )
  return true
}

// --- Git Inspection & Auto-Follow --------------------------------------------

function git(args, { timeout = 20_000 } = {}) {
  return runSync("git", args, { cwd: repoRoot, timeout })
}

function inspectGitStatus(options, { fetchRemote = true } = {}) {
  const porcelainRes = git(["status", "--porcelain"])
  if (porcelainRes.status !== 0) {
    throw new Error(`git status failed: ${porcelainRes.stderr}`)
  }

  const branchRes = git(["rev-parse", "--abbrev-ref", "HEAD"])
  if (branchRes.status !== 0) {
    throw new Error(`git rev-parse branch failed: ${branchRes.stderr}`)
  }
  const currentBranch = branchRes.stdout.trim()

  if (fetchRemote) {
    const fetchRes = git(["fetch", "--quiet", options.remote, options.branch], {
      timeout: 30_000,
    })
    if (fetchRes.status !== 0) {
      return {
        action: "fetch-error",
        message: (
          fetchRes.stderr ||
          fetchRes.stdout ||
          "git fetch failed"
        ).trim(),
      }
    }
  }

  const localRes = git(["rev-parse", "HEAD"])
  const remoteRef = `${options.remote}/${options.branch}`
  const remoteRes = git(["rev-parse", remoteRef])
  if (localRes.status !== 0 || remoteRes.status !== 0) {
    return {
      action: "fetch-error",
      message: `Cannot resolve HEAD or ${remoteRef}: ${(remoteRes.stderr || localRes.stderr).trim()}`,
    }
  }

  const localSha = localRes.stdout.trim()
  const remoteSha = remoteRes.stdout.trim()

  const ancestorRes = git(["merge-base", "--is-ancestor", localSha, remoteSha])
  const isAncestor = ancestorRes.status === 0

  let ahead = 0
  let behind = 0
  if (localSha !== remoteSha) {
    const counts = git([
      "rev-list",
      "--left-right",
      "--count",
      `${localSha}...${remoteSha}`,
    ])
    if (counts.status === 0) {
      const [a, b] = counts.stdout.trim().split(/\s+/).map(Number)
      ahead = Number.isFinite(a) ? a : 0
      behind = Number.isFinite(b) ? b : 0
    }
  }

  return evaluateGitState({
    porcelain: porcelainRes.stdout,
    currentBranch,
    targetBranch: options.branch,
    localSha,
    remoteSha,
    isAncestor,
    ahead,
    behind,
  })
}

function readGitFileAtRef(ref, repoRelPath) {
  const res = git(["show", `${ref}:${repoRelPath}`])
  return res.status === 0 ? res.stdout : null
}

// --- Dry-Run Mode ------------------------------------------------------------

async function runDryRun(options) {
  const gitState = inspectGitStatus(options, { fetchRemote: false })
  const net = resolveNetworkAddresses(
    networkInterfaces(),
    process.env.PLAYTEST_METRO_HOST,
  )
  const hashRecord = readNativeHashRecord(nativeHashPath)

  const lines = [
    `Repo root:      ${repoRoot}`,
    `Target:         ${options.target}`,
    `Branch:         ${options.remote}/${options.branch} (poll every ${options.pollSeconds}s)`,
    `Metro:          http://${options.host === "lan" ? net.primary : "localhost"}:${options.port} (--host ${options.host})`,
    `Auto-rebuild:   ${options.autoRebuild ? "enabled" : "disabled (--no-auto-rebuild)"}`,
    `Gradle workers: ${options.gradleWorkers}`,
    `Git state:      ${gitState.action}${
      gitState.localSha ? ` (HEAD ${gitState.localSha.slice(0, 7)})` : ""
    }`,
  ]

  if (options.target === "android") {
    const toolchain = resolveAndroidToolchain(options)
    lines.push(`Android SDK:    ${toolchain.sdkRoot ?? "not found"}`)
    const hasAdb = hasExecutable(toolchain.adb, toolchain.env)
    const backendInfo = resolveAndroidBackend(options, toolchain)
    lines.push(`adb available:  ${hasAdb ? toolchain.adb : "no"}`)
    lines.push(
      `Emulator host:  ${
        backendInfo.backend === "windows"
          ? `Windows (${backendInfo.emulator})`
          : isWslHost()
            ? "WSL (WSLg)"
            : "local"
      }`,
    )
    if (backendInfo.windowsEmulator) {
      lines.push(
        `Windows AVDs:   ${backendInfo.windowsAvds.length > 0 ? backendInfo.windowsAvds.join(", ") : "none"}`,
      )
    }
    lines.push(
      `Available AVDs: ${backendInfo.avds.length > 0 ? backendInfo.avds.join(", ") : "none"}`,
    )
    if (hasAdb) {
      try {
        const devices = await listAndroidDevices(toolchain)
        const selection = selectAndroidTarget({
          devices,
          avds: backendInfo.avds,
          requestedSerial: options.serial,
          requestedAvd: options.avd,
          envAvd: process.env.PLAYTEST_ANDROID_AVD,
        })
        lines.push(`Android plan:   ${JSON.stringify(selection)}`)
      } catch (err) {
        lines.push(`Android check:  ${err.message}`)
      }
    }
    const { hash, source } = computeNativeFingerprint(
      "android",
      options,
      toolchain.env,
    )
    lines.push(`Native hash:    ${hash.slice(0, 16)} (${source})`)
  } else if (options.target === "ios") {
    if (process.platform !== "darwin") {
      lines.push(
        "iOS plan:       unsupported on non-macOS host (use --target android or --target metro)",
      )
    } else {
      try {
        const sim = selectIosSimulator(
          listIosSimulators(),
          options.device,
          process.env.PLAYTEST_IOS_SIMULATOR,
        )
        lines.push(
          `iOS simulator:  ${sim ? `${sim.name} (${sim.udid}, ${sim.state})` : "none found"}`,
        )
      } catch (err) {
        lines.push(`iOS check:      ${err.message}`)
      }
      const { hash, source } = computeNativeFingerprint("ios", options)
      lines.push(`Native hash:    ${hash.slice(0, 16)} (${source})`)
    }
  } else {
    lines.push(`LAN IPs:        ${net.lan.join(", ") || "none"}`)
    lines.push(`Tailscale IPs:  ${net.tailscale.join(", ") || "none"}`)
    lines.push(
      `Dev client URL: ${buildDevClientUrl(net.primary, options.port)}`,
    )
  }

  lines.push(
    `Cached builds:  ${Object.keys(hashRecord).length > 0 ? Object.keys(hashRecord).join(", ") : "none"}`,
  )

  logBanner("Playtest dry-run (no changes made)", lines)
}

// --- Main Orchestration ------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(formatUsage())
    return
  }

  if (options.dryRun) {
    await runDryRun(options)
    return
  }

  const onSignal = (signal) => {
    logInfo(`Received ${signal}.`)
    void cleanup(options).finally(() => process.exit(0))
  }
  process.on("SIGINT", onSignal)
  process.on("SIGTERM", onSignal)

  // Runtime state for target
  let toolchain = null
  let androidDevice = null
  let iosSimulator = null
  let netAddresses = resolveNetworkAddresses(
    networkInterfaces(),
    process.env.PLAYTEST_METRO_HOST,
  )

  // Step 1: Initial git sync if clean & on target branch (so initial build uses latest main)
  const initialGit = inspectGitStatus(options, { fetchRemote: true })
  if (initialGit.action === "pull-ff") {
    const commits = git([
      "log",
      "--oneline",
      "--no-decorate",
      `${initialGit.localSha}..${initialGit.remoteSha}`,
    ])
      .stdout.trim()
      .split(/\r?\n/)
      .filter(Boolean)
    logBanner(
      `Fast-forwarding ${options.branch} (${initialGit.localSha.slice(0, 7)} → ${initialGit.remoteSha.slice(0, 7)})`,
      commits.slice(0, 10),
    )
    const pull = git(["pull", "--ff-only", options.remote, options.branch])
    if (pull.status !== 0) {
      logWarn(`Initial git pull --ff-only failed: ${pull.stderr.trim()}`)
    }
  } else if (initialGit.action === "pause-dirty") {
    logWarn(
      `Working tree has ${initialGit.dirtyCount} uncommitted change(s) — auto-pull paused until clean.`,
    )
  } else if (initialGit.action === "pause-wrong-branch") {
    logWarn(
      `On branch '${initialGit.currentBranch}' (expected '${options.branch}') — auto-pull paused until you switch back or pass --branch ${initialGit.currentBranch}.`,
    )
  } else if (initialGit.action === "fetch-error") {
    logWarn(
      `Initial git fetch failed (${initialGit.message}) — will retry on poll.`,
    )
  }

  // Step 2: Prepare target device / simulator & build dev client if needed
  await ensureDependenciesInstalled(options)

  if (options.target === "android") {
    toolchain = resolveAndroidToolchain(options)
    androidDevice = await ensureAndroidDevice(options, toolchain)
    setupAndroidPortReverse(toolchain, androidDevice.serial, options)

    const hashKey = `android:${androidDevice.serial}:${androidDevice.abi}`
    const stored = readNativeHashRecord(nativeHashPath)[hashKey]?.hash
    const { hash } = computeNativeFingerprint("android", options, toolchain.env)
    const installed = isAndroidAppInstalled(toolchain, androidDevice.serial)

    if (options.forceRebuild || !installed || stored !== hash) {
      const reason = options.forceRebuild
        ? "--force-rebuild requested"
        : !installed
          ? `${APP_ID} not installed on ${androidDevice.serial}`
          : "native fingerprint changed since last playtest build"

      if (!options.autoRebuild && installed && !options.forceRebuild) {
        logWarn(
          `Native fingerprint changed, but --no-auto-rebuild is set. Skipping build (run with --force-rebuild if the app crashes).`,
        )
      } else {
        await buildAndInstallAndroid(options, toolchain, androidDevice, {
          cleanPrebuild: stored !== undefined && stored !== hash,
          reason,
        })
      }
    } else {
      logSuccess(
        `Android dev client up to date (${hash.slice(0, 12)}) — skipping native build.`,
      )
    }
  } else if (options.target === "ios") {
    iosSimulator = ensureIosSimulator(options)
    const hashKey = `ios:${iosSimulator.udid}`
    const stored = readNativeHashRecord(nativeHashPath)[hashKey]?.hash
    const { hash } = computeNativeFingerprint("ios", options)
    const installed = isIosAppInstalled(iosSimulator.udid)

    if (options.forceRebuild || !installed || stored !== hash) {
      const reason = options.forceRebuild
        ? "--force-rebuild requested"
        : !installed
          ? `${APP_ID} not installed on ${iosSimulator.name}`
          : "native fingerprint changed since last playtest build"

      if (!options.autoRebuild && installed && !options.forceRebuild) {
        logWarn(
          `Native fingerprint changed, but --no-auto-rebuild is set. Skipping build.`,
        )
      } else {
        await buildAndInstallIos(options, iosSimulator, {
          cleanPrebuild: stored !== undefined && stored !== hash,
          reason,
        })
      }
    } else {
      logSuccess(
        `iOS dev client up to date (${hash.slice(0, 12)}) — skipping native build.`,
      )
    }
  }

  // Step 3: Start Metro and launch app (unless --once without Metro)
  await startMetro(options, {
    clearCache: false,
    lanHost: options.target === "metro" ? netAddresses.primary : null,
  })

  const openApp = () => {
    if (options.target === "android" && androidDevice) {
      openAndroidDevClient(toolchain, androidDevice.serial, options)
    } else if (options.target === "ios" && iosSimulator) {
      openIosDevClient(iosSimulator.udid, options)
    }
  }

  openApp()

  const summaryLines = [
    `Following:  ${options.remote}/${options.branch} (polling every ${options.pollSeconds}s)`,
    `Metro:      http://localhost:${options.port}`,
  ]
  if (options.target === "android" && androidDevice) {
    summaryLines.push(
      `Android:    ${androidDevice.serial} (${androidDevice.abi}) via adb reverse`,
    )
  } else if (options.target === "ios" && iosSimulator) {
    summaryLines.push(`iOS:        ${iosSimulator.name} (${iosSimulator.udid})`)
  } else {
    netAddresses = resolveNetworkAddresses(
      networkInterfaces(),
      process.env.PLAYTEST_METRO_HOST,
    )
    for (const ip of netAddresses.lan) {
      summaryLines.push(`LAN URL:    http://${ip}:${options.port}`)
      summaryLines.push(`Dev client: ${buildDevClientUrl(ip, options.port)}`)
    }
    for (const ip of netAddresses.tailscale) {
      summaryLines.push(`Tailscale:  http://${ip}:${options.port}`)
      summaryLines.push(`Dev client: ${buildDevClientUrl(ip, options.port)}`)
    }
    if (netAddresses.lan.length === 0 && netAddresses.tailscale.length === 0) {
      summaryLines.push(
        `Dev client: ${buildDevClientUrl(netAddresses.primary, options.port)}`,
      )
    }
  }
  if (process.stdin.isTTY && !options.once) {
    summaryLines.push(
      `Keys:       [r] reload  [f] fetch now  [b] rebuild native  [o] open app  [q] quit`,
    )
  }
  logBanner("Live Playtest Ready", summaryLines)

  if (options.once) {
    await cleanup(options)
    return
  }

  // Step 4: Optional TTY keyboard shortcuts
  let forceRebuildRequested = false
  if (process.stdin.isTTY) {
    try {
      process.stdin.setRawMode(true)
      process.stdin.resume()
      rawModeEnabled = true
      process.stdin.on("data", (buf) => {
        const key = buf.toString("utf8")
        if (key === "\u0003" || key === "q" || key === "Q") {
          void cleanup(options).finally(() => process.exit(0))
        } else if (key === "r" || key === "R") {
          logInfo("Manual reload requested...")
          void broadcastMetroReload(options.port).then((ok) => {
            if (ok) logSuccess("Sent reload to connected client(s).")
            else logWarn("Could not reach Metro reload socket.")
          })
        } else if (key === "f" || key === "F") {
          logInfo(`Checking ${options.remote}/${options.branch} now...`)
          wakeLoop("manual-fetch")
        } else if (key === "o" || key === "O") {
          openApp()
        } else if (key === "b" || key === "B") {
          if (options.target === "metro") {
            logWarn("Cannot rebuild native binary in --target metro mode.")
          } else {
            forceRebuildRequested = true
            wakeLoop("manual-rebuild")
          }
        }
      })
    } catch {
      // Non-fatal if TTY raw mode isn't supported.
    }
  }

  // Step 5: Continuous origin/<branch> auto-follow loop
  let lastWarningKey =
    initialGit.action === "pause-dirty" ||
    initialGit.action === "pause-wrong-branch"
      ? initialGit.action
      : null

  async function applyTierRefresh(classification, oldSha, newSha) {
    if (classification.tier === "none") {
      logInfo("No mobile/ changes in this update — app already up to date.")
      return
    }
    if (classification.tier === "meta") {
      logInfo("Only mobile tests/scripts/docs changed — no app reload needed.")
      return
    }

    if (classification.tier === "js") {
      logSuccess(
        `Tier 1 (JS/assets): ${classification.files.length} file(s) updated — Metro Fast Refresh active.`,
      )
      if (classification.needsFullReload) {
        await sleepInterruptible(450)
        const ok = await broadcastMetroReload(options.port)
        if (ok) {
          logInfo(
            "Triggered full Metro reload (routes/migrations/config changed).",
          )
        }
      }
      return
    }

    if (classification.tier === "deps") {
      logInfo(
        `Tier 2 (deps/config): ${classification.triggers.join(", ")} — updating and restarting Metro...`,
      )
      if (classification.needsInstall) {
        await ensureDependenciesInstalled(options, { force: true })
      }
      await startMetro(options, {
        clearCache: true,
        lanHost: options.target === "metro" ? netAddresses.primary : null,
      })
      openApp()
      await sleepInterruptible(800)
      await broadcastMetroReload(options.port)
      return
    }

    // Tier 3: Native change detected
    logWarn(
      `Tier 3 (native change detected): ${classification.triggers.join(", ")}`,
    )
    if (classification.needsInstall) {
      await ensureDependenciesInstalled(options, { force: true })
    }

    if (options.target === "metro") {
      logWarn(
        "Physical device (--target metro) cannot be rebuilt from here — rebuild/reinstall the dev client on your device if native APIs changed. Restarting Metro with --clear...",
      )
      await startMetro(options, {
        clearCache: true,
        lanHost: netAddresses.primary,
      })
      return
    }

    const platform = options.target === "android" ? "android" : "ios"
    const hashKey =
      options.target === "android"
        ? `android:${androidDevice.serial}:${androidDevice.abi}`
        : `ios:${iosSimulator.udid}`
    const storedHash = readNativeHashRecord(nativeHashPath)[hashKey]?.hash
    const { hash: newHash, source } = computeNativeFingerprint(
      platform,
      options,
      toolchain?.env ?? {},
    )

    if (source === "expo-fingerprint" && storedHash && storedHash === newHash) {
      logSuccess(
        `Expo native fingerprint unchanged (${newHash.slice(0, 12)}) — skipping native rebuild and restarting Metro!`,
      )
      await startMetro(options, { clearCache: true })
      openApp()
      return
    }

    if (!options.autoRebuild) {
      logWarn(
        `Native rebuild required (${oldSha.slice(0, 7)} → ${newSha.slice(0, 7)}), skipped because --no-auto-rebuild is set. Press [b] or run 'pnpm --dir mobile ${platform}' to rebuild.`,
      )
      await startMetro(options, { clearCache: true })
      return
    }

    await stopMetro()
    if (options.target === "android") {
      await buildAndInstallAndroid(options, toolchain, androidDevice, {
        cleanPrebuild: true,
        reason: `native change (${classification.triggers.join(", ")})`,
      })
    } else {
      await buildAndInstallIos(options, iosSimulator, {
        cleanPrebuild: true,
        reason: `native change (${classification.triggers.join(", ")})`,
      })
    }
    await startMetro(options, { clearCache: true })
    openApp()
  }

  while (!shuttingDown) {
    const wakeReason = await sleepInterruptible(options.pollSeconds * 1000)
    if (shuttingDown || wakeReason === "metro-exited") break

    if (forceRebuildRequested) {
      forceRebuildRequested = false
      try {
        await stopMetro()
        if (options.target === "android") {
          await buildAndInstallAndroid(options, toolchain, androidDevice, {
            cleanPrebuild: true,
            reason: "manual rebuild ([b])",
          })
        } else if (options.target === "ios") {
          await buildAndInstallIos(options, iosSimulator, {
            cleanPrebuild: true,
            reason: "manual rebuild ([b])",
          })
        }
        await startMetro(options, { clearCache: true })
        openApp()
      } catch (err) {
        logError(`Manual rebuild failed: ${err.message}`)
        if (!metroProcess && !shuttingDown) {
          try {
            await startMetro(options, { clearCache: false })
          } catch (metroErr) {
            logError(`Failed to restart Metro: ${metroErr.message}`)
            break
          }
        }
      }
      continue
    }

    let state
    try {
      state = inspectGitStatus(options, { fetchRemote: true })
    } catch (err) {
      logWarn(`Git status check failed: ${err.message}`)
      continue
    }

    if (state.action === "fetch-error") {
      if (lastWarningKey !== "fetch-error") {
        logWarn(
          `Could not fetch ${options.remote}/${options.branch}: ${state.message} (retrying...)`,
        )
        lastWarningKey = "fetch-error"
      }
      continue
    }

    if (state.action === "pause-dirty") {
      if (lastWarningKey !== "pause-dirty") {
        logWarn(
          `Working tree is dirty (${state.dirtyCount} file(s)) — pausing auto-pull until clean. Your edits will never be overwritten.`,
        )
        lastWarningKey = "pause-dirty"
      }
      continue
    }

    if (state.action === "pause-wrong-branch") {
      const key = `wrong-branch:${state.currentBranch}`
      if (lastWarningKey !== key) {
        logWarn(
          `Checked out branch '${state.currentBranch}', expected '${state.targetBranch}' — pausing auto-pull until you switch back.`,
        )
        lastWarningKey = key
      }
      continue
    }

    if (state.action === "pause-ahead") {
      const key = `ahead:${state.localSha}`
      if (lastWarningKey !== key) {
        logWarn(
          `Local '${options.branch}' is ${state.ahead} commit(s) ahead of ${options.remote}/${options.branch} — leaving local commits untouched.`,
        )
        lastWarningKey = key
      }
      continue
    }

    if (state.action === "pause-diverged") {
      const key = `diverged:${state.localSha}:${state.remoteSha}`
      if (lastWarningKey !== key) {
        logWarn(
          `Local '${options.branch}' diverged from ${options.remote}/${options.branch} (${state.ahead} ahead, ${state.behind} behind) — auto-pull paused to protect local commits. Run 'git reset --hard ${options.remote}/${options.branch}' if you want to realign.`,
        )
        lastWarningKey = key
      }
      continue
    }

    if (lastWarningKey !== null) {
      logSuccess(`Resumed auto-following ${options.remote}/${options.branch}.`)
      lastWarningKey = null
    }

    if (state.action === "up-to-date") {
      continue
    }

    if (state.action === "pull-ff") {
      const oldSha = state.localSha
      const newSha = state.remoteSha

      const commits = git([
        "log",
        "--oneline",
        "--no-decorate",
        `${oldSha}..${newSha}`,
      ])
        .stdout.trim()
        .split(/\r?\n/)
        .filter(Boolean)

      const changedFiles = git(["diff", "--name-only", `${oldSha}..${newSha}`])
        .stdout.trim()
        .split(/\r?\n/)
        .filter(Boolean)

      let pkgDiff = null
      if (changedFiles.includes("mobile/package.json")) {
        pkgDiff = diffPackageJson(
          readGitFileAtRef(oldSha, "mobile/package.json"),
          readGitFileAtRef(newSha, "mobile/package.json"),
        )
      }

      const classification = classifyChanges(changedFiles, pkgDiff)

      logBanner(
        `New commits on ${options.remote}/${options.branch} (${oldSha.slice(0, 7)} → ${newSha.slice(0, 7)})`,
        [
          ...commits.slice(0, 12),
          ...(commits.length > 12
            ? [`... and ${commits.length - 12} more`]
            : []),
          "",
          `Refresh tier: ${bold(classification.tier.toUpperCase())}`,
        ],
      )

      const pullRes = git(["pull", "--ff-only", options.remote, options.branch])
      if (pullRes.status !== 0) {
        logWarn(
          `git pull --ff-only failed (working tree may have changed mid-pull): ${pullRes.stderr.trim()}`,
        )
        continue
      }

      try {
        await applyTierRefresh(classification, oldSha, newSha)
      } catch (err) {
        logError(
          `Refresh failed after pulling ${newSha.slice(0, 7)}: ${err.message}`,
        )
        if (!metroProcess && !shuttingDown) {
          try {
            await startMetro(options, { clearCache: false })
          } catch (metroErr) {
            logError(`Could not recover Metro: ${metroErr.message}`)
            break
          }
        }
      }
    }
  }

  await cleanup(options)
}

main().catch((err) => {
  logError(err?.message ?? String(err))
  void cleanup().finally(() => process.exit(1))
})
