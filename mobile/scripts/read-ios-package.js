// Is the iPhone app complete, with its widget, its watch app and the widget of the
// watch? Reads an archive, or the signed file that a release run keeps, on any system.
//
// Usage: node mobile/scripts/read-ios-package.js <.app | .xcarchive | .ipa>
//          [--watch] [--signed] [--build <number>]
//
// --watch   the watch app and its widget must be there; without it, they must not
// --signed  each part must have its profile, and the App Group in it
// --build   the build number that each part must have
//
// Ends with 0 when the app is complete, 1 when it is not, 2 when it cannot be read.

const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const { createRequire } = require("node:module")
const os = require("node:os")
const path = require("node:path")

const { appGroupFor } = require("../modules/schedule-widget/app.plugin.js")
const { PARTS } = require("../watch/app.plugin.js")

// Reads the binary property lists too. It comes with `xcode`.
const plist = createRequire(require.resolve("xcode"))("simple-plist")

const USAGE =
  "Usage: read-ios-package.js <.app | .xcarchive | .ipa> [--watch] [--signed] [--build <number>]"

const VERSIONS = ["CFBundleShortVersionString", "CFBundleVersion"]
const GROUPS = "com.apple.security.application-groups"
const APP_ID = "application-identifier"
const TEAM = "com.apple.developer.team-identifier"
const USER_DEFAULTS = "NSPrivacyAccessedAPICategoryUserDefaults"
const WIDGET_POINT = "com.apple.widgetkit-extension"
// A name of React Native, Hermes and Expo that a program made with them contains.
const REACT = ["RCTBridge", "hermes", "ExpoModulesCore"]

// Old watches need the program of 32 bits.
const WATCH_PROCESSORS = ["arm64", "arm64_32"]

// Numbers of the format of programs, <mach-o/loader.h>, <mach-o/fat.h> and the
// signatures of <kern/cs_blobs.h>.
const FOR_SEVERAL = 0xcafebabe
const FOR_SEVERAL_64 = 0xcafebabf
const HEADER_SIZES = { 0xfeedface: 28, 0xfeedfacf: 32 }
const PROCESSORS = { 0x0100000c: "arm64", 0x0200000c: "arm64_32" }
const CODE_SIGNATURE = 0x1d
const SIGNATURE = 0xfade0cc0
const ENTITLEMENTS_SLOT = 5
const ENTITLEMENTS = 0xfade7171

const [watchApp, watchWidget] = PARTS
// `defaults`: the reasons that a part must give to Apple for its use of UserDefaults.
const PHONE = [
  { path: "", id: "", defaults: ["CA92.1", "1C8F.1"] },
  {
    path: "PlugIns/TimeCalendarWidget.appex",
    id: ".TimeCalendarWidget",
    isWidget: true,
    defaults: ["1C8F.1"],
  },
]
const WATCH = [
  {
    path: `Watch/${watchApp.target}.app`,
    id: `.${watchApp.bundleSuffix}`,
    isWatch: true,
  },
  {
    path: `Watch/${watchApp.target}.app/PlugIns/${watchWidget.target}.appex`,
    id: `.${watchWidget.bundleSuffix}`,
    isWatch: true,
    isWidget: true,
  },
]

const list = (folder) =>
  fs.existsSync(folder) ? fs.readdirSync(folder).sort() : []

/** Every file and folder of a package, as paths from it. `readdir` alone follows links. */
function walk(root, folder = "") {
  return fs
    .readdirSync(path.join(root, folder), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const inside = path.join(folder, entry.name)
      const found = { path: inside, isLink: entry.isSymbolicLink() }
      return entry.isDirectory() ? [found, ...walk(root, inside)] : [found]
    })
}

const findBundles = (root) =>
  walk(root).flatMap(({ path: name }) =>
    /\.(app|appex)$/.test(name) ? [name] : [],
  )

/** Stops at a link to something that is not in the package. */
function refuseLinksOutside(root) {
  const inside = fs.realpathSync(root) + path.sep
  for (const entry of walk(root)) {
    if (!entry.isLink) continue
    const link = path.join(root, entry.path)
    if (!fs.existsSync(link) || !fs.realpathSync(link).startsWith(inside))
      throw new Error(`${entry.path} is a link that leaves the package`)
  }
}

/** The property list written inside another file, after `start`. */
function readEmbeddedPlist(content, start) {
  const end = content.indexOf("</plist>", start)
  return plist.parse(content.subarray(start, end + "</plist>".length))
}

/** `size` bytes from `start`, or null when there are none or they are not all there. */
const cut = (content, start, size) =>
  size > 0 && start + size <= content.length
    ? content.subarray(start, start + size)
    : null

/** A blob of a signature: its kind and its length come first. */
function cutBlob(content, start, kind) {
  const blob = cut(content, start, content.readUInt32BE(start + 4))
  return blob?.readUInt32BE(0) === kind ? blob : null
}

/** The program of each processor, from a file made for one or for several. */
function readPrograms(file) {
  const name = path.basename(file)
  const content = fs.readFileSync(file)
  const kind = content.readUInt32BE(0)
  if (kind === FOR_SEVERAL_64)
    throw new Error(
      `${name} has a table of 64 bits, which this script does not read`,
    )
  if (kind !== FOR_SEVERAL && !HEADER_SIZES[content.readUInt32LE(0)])
    throw new Error(`${name} is not a program`)
  try {
    return (kind === FOR_SEVERAL ? readSlices(content) : [content]).map(
      (program) => ({
        processor: readProcessor(program),
        entitlements: readEntitlements(program),
      }),
    )
  } catch {
    // Something is missing, or a number leads out of the file.
    throw new Error(`${name} is not a complete program`)
  }
}

/** The programs of a file made for several processors. */
function readSlices(content) {
  const table = cut(content, 8, 20 * content.readUInt32BE(4))
  // For each one: number, kind, start, size, alignment.
  return Array.from({ length: table.length / 20 }, (_, index) =>
    cut(
      content,
      table.readUInt32BE(20 * index + 8),
      table.readUInt32BE(20 * index + 12),
    ),
  )
}

function readProcessor(program) {
  const number = program.readUInt32LE(4)
  return PROCESSORS[number] ?? `processor ${number}`
}

/** The entitlements in the signature of a program made for one processor. */
function readEntitlements(program) {
  const commands = cut(
    program,
    HEADER_SIZES[program.readUInt32LE(0)],
    program.readUInt32LE(20),
  )
  let start = 0
  for (let left = program.readUInt32LE(16); left > 0; left -= 1) {
    const command = cut(commands, start, commands.readUInt32LE(start + 4))
    if (command.readUInt32LE(0) === CODE_SIGNATURE)
      return readSignature(
        cut(program, command.readUInt32LE(8), command.readUInt32LE(12)),
      )
    start += command.length
  }
  return {}
}

function readSignature(content) {
  const signature = cutBlob(content, 0, SIGNATURE)
  for (let index = 0; index < signature.readUInt32BE(8); index += 1)
    if (signature.readUInt32BE(12 + 8 * index) === ENTITLEMENTS_SLOT) {
      const start = signature.readUInt32BE(16 + 8 * index)
      return plist.parse(cutBlob(signature, start, ENTITLEMENTS).subarray(8))
    }
  return {}
}

function readProfile(folder) {
  const file = path.join(folder, "embedded.mobileprovision")
  if (!fs.existsSync(file)) return null
  const content = fs.readFileSync(file)
  return readEmbeddedPlist(content, content.indexOf("<?xml"))
}

/** What is wrong with the privacy manifest of a part, or null. */
function checkPrivacyManifest(folder, { defaults = [] }) {
  const file = path.join(folder, "PrivacyInfo.xcprivacy")
  if (!fs.existsSync(file)) return "it has no privacy manifest"
  let manifest
  try {
    manifest = plist.parse(fs.readFileSync(file))
  } catch {
    return "its privacy manifest cannot be read"
  }
  if (manifest?.NSPrivacyTracking !== false)
    return "its privacy manifest does not say that it does not track"
  const uses = manifest.NSPrivacyAccessedAPITypes ?? []
  if (
    !Array.isArray(uses) ||
    !uses.every((use) => Array.isArray(use.NSPrivacyAccessedAPITypeReasons))
  )
    return "its privacy manifest does not give its reasons as lists"
  const reasons = uses
    .filter((use) => use.NSPrivacyAccessedAPIType === USER_DEFAULTS)
    .flatMap((use) => use.NSPrivacyAccessedAPITypeReasons)
  const missing = defaults.filter((reason) => !reasons.includes(reason))
  return missing.length > 0
    ? `its privacy manifest does not give ${missing.join(", ")} for UserDefaults`
    : null
}

/** A text also has `includes`, and it would accept a part of a longer name. */
const hasGroup = (entitlements, group) =>
  Array.isArray(entitlements[GROUPS]) && entitlements[GROUPS].includes(group)

/** What is wrong with one part. `owner` is the profile of the iPhone app. */
function checkPart(folder, part, { app, owner, build, signed }) {
  const problems = []
  const need = (isRight, problem) => {
    if (!isRight) problems.push(problem)
  }
  const info = plist.parse(fs.readFileSync(path.join(folder, "Info.plist")))
  const id = `${app.CFBundleIdentifier}${part.id}`
  const group = appGroupFor(app.CFBundleIdentifier)
  const files = list(folder)
  const file = path.join(folder, info.CFBundleExecutable)
  const programs = readPrograms(file)

  need(
    info.CFBundleIdentifier === id,
    `its identifier is ${info.CFBundleIdentifier}, not ${id}`,
  )
  for (const key of VERSIONS)
    need(
      info[key] === app[key],
      `${key} is ${info[key]}, and ${app[key]} in the iPhone app`,
    )
  need(
    build === undefined || info.CFBundleVersion === build,
    `its build number is ${info.CFBundleVersion}, not ${build}`,
  )
  if (part.isWidget)
    need(
      info.NSExtension?.NSExtensionPointIdentifier === WIDGET_POINT,
      "it is not a widget",
    )

  const privacyProblem = checkPrivacyManifest(folder, part)
  need(!privacyProblem, privacyProblem)

  if (part.isWatch) {
    need(
      info.CFBundleSupportedPlatforms?.join() === "WatchOS" &&
        info.UIDeviceFamily?.join() === "4",
      "it is not built for the watch",
    )
    need(
      info.MinimumOSVersion === "10.0",
      `it needs watchOS ${info.MinimumOSVersion}, not 10.0`,
    )
    need(
      info.ITSAppUsesNonExemptEncryption === false,
      "it does not answer about encryption",
    )
    need(
      WATCH_PROCESSORS.every((name) =>
        programs.some(({ processor }) => processor === name),
      ),
      "it is not built for both 32-bit and 64-bit watches",
    )
    need(
      !files.includes("Frameworks") &&
        !files.some((name) => name.endsWith(".jsbundle")) &&
        !REACT.some((name) => fs.readFileSync(file).includes(name)),
      "it contains React Native",
    )
    if (!part.isWidget) {
      need(info.WKApplication === true, "WKApplication is not true")
      need(
        info.WKCompanionAppBundleIdentifier === app.CFBundleIdentifier,
        "it does not name the iPhone app",
      )
      need(
        info.WKRunsIndependentlyOfCompanionApp !== true,
        "it says that it works without the iPhone app",
      )
      need(
        info.CFBundleIcons?.CFBundlePrimaryIcon?.CFBundleIconName ===
          "AppIcon" && files.includes("Assets.car"),
        "it has no icon",
      )
    }
  }

  for (const { processor, entitlements } of programs)
    need(
      hasGroup(entitlements, group),
      `its entitlements for ${processor} do not have ${group}`,
    )

  if (signed) {
    const profile = readProfile(folder)
    const allowed = profile?.Entitlements ?? {}
    const [prefix] = owner[APP_ID]?.split(".") ?? []
    need(profile, "it has no profile")
    need(
      allowed[APP_ID] === `${prefix}.${id}`,
      `its profile is for ${allowed[APP_ID]}, not ${prefix}.${id}`,
    )
    need(
      allowed[TEAM] && allowed[TEAM] === owner[TEAM],
      `its profile is of the team ${allowed[TEAM]}, and the one of the iPhone app is of ${owner[TEAM]}`,
    )
    need(hasGroup(allowed, group), `its profile does not have ${group}`)
    need(profile?.ExpirationDate > new Date(), "its profile is over")
    for (const { processor, entitlements } of programs)
      for (const key of [APP_ID, TEAM])
        need(
          entitlements[key] === allowed[key],
          `its signature for ${processor} says ${entitlements[key]}, and its profile ${allowed[key]}`,
        )
  }
  return { info, problems }
}

/** What is wrong with the whole app, one sentence each. Prints each part. */
function checkApp(folder, { watch = false, signed = false, build } = {}) {
  const app = plist.parse(fs.readFileSync(path.join(folder, "Info.plist")))
  const owner = readProfile(folder)?.Entitlements ?? {}
  const expected = watch ? [...PHONE, ...WATCH] : PHONE
  const found = ["", ...findBundles(folder)]
  const problems = found
    .filter((part) => !expected.some((other) => other.path === part))
    .map((part) => `${part} must not be there`)
  for (const key of VERSIONS)
    if (typeof app[key] !== "string" || app[key].trim() === "")
      problems.push(`The iPhone app: it has no ${key}`)
  const hasWatchApp = found.includes(WATCH[0].path)
  if ((app.HasWatchApp === true) !== hasWatchApp)
    problems.push(
      `The iPhone app: it ${hasWatchApp ? "has a watch app" : "has no watch app"}, and HasWatchApp is ${app.HasWatchApp}`,
    )
  for (const part of expected) {
    const name = part.path || "The iPhone app"
    if (!found.includes(part.path)) {
      problems.push(`${name} is missing`)
      continue
    }
    const result = checkPart(path.join(folder, part.path), part, {
      app,
      owner,
      build,
      signed,
    })
    problems.push(...result.problems.map((problem) => `${name}: ${problem}`))
    const { info } = result
    console.log(
      `${name}: ${info.CFBundleIdentifier} ${info.CFBundleShortVersionString} (${info.CFBundleVersion})`,
    )
  }
  return problems
}

/** Checks the only app of a package, which must be in `place`. */
function checkOnlyApp(root, place, options) {
  refuseLinksOutside(root)
  const found = findBundles(root).filter(
    (name) => !/\.(app|appex)\//.test(name),
  )
  const [app] = found
  if (found.length !== 1 || !/^[^/]+\.app$/.test(path.relative(place, app)))
    throw new Error(
      `it must have one app, in ${place}, and it has ${found.join(", ") || "none"}`,
    )
  return checkApp(path.join(root, app), options)
}

function checkPackage(file, options) {
  if (file.endsWith(".xcarchive"))
    return checkOnlyApp(path.join(file, "Products"), "Applications", options)
  if (/\.app\/?$/.test(file)) {
    refuseLinksOutside(file)
    return checkApp(file, options)
  }
  if (!file.endsWith(".ipa"))
    throw new Error("it is not an .app, an .xcarchive or an .ipa")
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ios-package-"))
  try {
    try {
      execFileSync("unzip", ["-q", path.resolve(file), "-d", folder], {
        stdio: "pipe",
      })
    } catch {
      throw new Error("unzip cannot open it")
    }
    return checkOnlyApp(folder, "Payload", options)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
}

function readArguments() {
  const { positionals, values } = require("node:util").parseArgs({
    allowPositionals: true,
    options: {
      watch: { type: "boolean" },
      signed: { type: "boolean" },
      build: { type: "string", multiple: true },
    },
  })
  const { build: builds = [], ...options } = values
  if (positionals.length !== 1) throw new Error("One package")
  if (builds.length > 1 || !builds.every((build) => /^\d+$/.test(build)))
    throw new Error("One build number")
  return { file: positionals[0], options: { ...options, build: builds[0] } }
}

function main() {
  let asked
  try {
    asked = readArguments()
  } catch {
    console.error(USAGE)
    return 2
  }
  try {
    const problems = checkPackage(asked.file, asked.options)
    for (const problem of problems) console.error(`::error::${problem}`)
    if (problems.length === 0) console.log("The iPhone app is complete.")
    return problems.length === 0 ? 0 : 1
  } catch (error) {
    const [reason] = String(error.message ?? error).split("\n")
    console.error(`::error::Cannot read ${asked.file}: ${reason}`)
    return 2
  }
}

if (require.main === module) process.exitCode = main()

module.exports = { checkPackage }
