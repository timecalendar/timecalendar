// Is the iPhone app complete, with its widget, its watch app and the widget of the
// watch? Reads an archive, or the signed file that a release run keeps, on any system.
//
// Usage: node mobile/scripts/read-ios-package.js <.app | .xcarchive | .ipa>
//          [--watch] [--signed] [--build <number>]
//
// --watch   the watch app and its widget must be there; without it, they must not
// --signed  each part must have its profile, and the App Group in it
// --build   the build number that each part must have

const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const { createRequire } = require("node:module")
const os = require("node:os")
const path = require("node:path")

const { appGroupFor } = require("../modules/schedule-widget/app.plugin.js")
const { PARTS } = require("../watch/app.plugin.js")

// Reads the binary property lists too. It comes with `xcode`.
const plist = createRequire(require.resolve("xcode"))("simple-plist")

const GROUPS = "com.apple.security.application-groups"
const WIDGET_POINT = "com.apple.widgetkit-extension"
// A name of React Native, Hermes and Expo that a program made with them contains.
const REACT = ["RCTBridge", "hermes", "ExpoModulesCore"]

// The numbers of arm64 and arm64_32: old watches need the program of 32 bits.
const WATCH_PROCESSORS = [0x0100000c, 0x0200000c]

const [watchApp, watchWidget] = PARTS
const PHONE = [
  { path: "", id: "" },
  {
    path: "PlugIns/TimeCalendarWidget.appex",
    id: ".TimeCalendarWidget",
    isWidget: true,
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

/** Every app and extension inside `app`, as paths from it. */
function findParts(app, inside = "") {
  return ["PlugIns", "Watch"].flatMap((folder) =>
    list(path.join(app, inside, folder))
      .filter((name) => /\.(app|appex)$/.test(name))
      .flatMap((name) => {
        const part = path.posix.join(inside, folder, name)
        return [part, ...findParts(app, part)]
      }),
  )
}

/** The processors of a program made for several ones, and none for another. */
function readProcessors(program) {
  if (program.readUInt32BE(0) !== 0xcafebabe) return []
  // Their count, then 20 bytes for each one, which begin with its number.
  return Array.from({ length: program.readUInt32BE(4) }, (_, index) =>
    program.readUInt32BE(8 + 20 * index),
  )
}

/** The property list written inside another file, after `start`. */
function readEmbeddedPlist(content, start) {
  const end = content.indexOf("</plist>", start)
  return plist.parse(content.subarray(start, end + "</plist>".length))
}

/** The entitlements in the signature of a program, one for each processor. */
function readEntitlements(program) {
  // The magic number of the entitlements, the length, then the property list.
  const magic = Buffer.from("fade7171", "hex")
  const found = []
  let at = program.indexOf(magic)
  while (at !== -1) {
    if (program.subarray(at + 8, at + 13).toString() === "<?xml")
      found.push(readEmbeddedPlist(program, at + 8))
    at = program.indexOf(magic, at + 1)
  }
  return found
}

function readProfile(folder) {
  const file = path.join(folder, "embedded.mobileprovision")
  if (!fs.existsSync(file)) return null
  const content = fs.readFileSync(file)
  return readEmbeddedPlist(content, content.indexOf("<?xml"))
}

/** What is wrong with one part, as sentences. */
function checkPart(folder, part, { app, build, signed }) {
  const problems = []
  const need = (isRight, problem) => {
    if (!isRight) problems.push(problem)
  }
  const info = plist.parse(fs.readFileSync(path.join(folder, "Info.plist")))
  const id = `${app.CFBundleIdentifier}${part.id}`
  const group = appGroupFor(app.CFBundleIdentifier)
  const files = list(folder)
  const program = fs.readFileSync(path.join(folder, info.CFBundleExecutable))

  need(
    info.CFBundleIdentifier === id,
    `its identifier is ${info.CFBundleIdentifier}, not ${id}`,
  )
  for (const key of ["CFBundleShortVersionString", "CFBundleVersion"])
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
    const processors = readProcessors(program)
    need(
      WATCH_PROCESSORS.every((number) => processors.includes(number)),
      "it is not built for both 32-bit and 64-bit watches",
    )
    need(files.includes("PrivacyInfo.xcprivacy"), "it has no privacy manifest")
    need(
      !files.includes("Frameworks") &&
        !files.some((name) => name.endsWith(".jsbundle")) &&
        !REACT.some((name) => program.includes(name)),
      "it contains React Native",
    )
    if (!part.isWidget) {
      need(info.WKApplication === true, "WKApplication is not true")
      need(
        info.WKCompanionAppBundleIdentifier === app.CFBundleIdentifier,
        "it does not name the iPhone app",
      )
      need(
        info.CFBundleIcons?.CFBundlePrimaryIcon?.CFBundleIconName ===
          "AppIcon" && files.includes("Assets.car"),
        "it has no icon",
      )
    }
  }

  const entitlements = readEntitlements(program)
  need(
    entitlements.length > 0 &&
      entitlements.every((entry) => entry[GROUPS]?.includes(group)),
    `its entitlements do not have ${group}`,
  )

  if (signed) {
    const profile = readProfile(folder)
    const allowed = profile?.Entitlements ?? {}
    need(profile, "it has no profile")
    need(
      allowed["application-identifier"]?.replace(/^[^.]+\./, "") === id,
      `its profile is not for ${id}`,
    )
    need(allowed[GROUPS]?.includes(group), `its profile does not have ${group}`)
    need(profile?.ExpirationDate > new Date(), "its profile is over")
  }
  return { info, problems }
}

/** What is wrong with the whole app, one sentence each. Prints each part. */
function checkApp(folder, { watch = false, signed = false, build } = {}) {
  const app = plist.parse(fs.readFileSync(path.join(folder, "Info.plist")))
  const expected = watch ? [...PHONE, ...WATCH] : PHONE
  const found = ["", ...findParts(folder)]
  const problems = found
    .filter((part) => !expected.some((other) => other.path === part))
    .map((part) => `${part} must not be there`)
  for (const part of expected) {
    const name = part.path || "The iPhone app"
    if (!found.includes(part.path)) {
      problems.push(`${name} is missing`)
      continue
    }
    const result = checkPart(path.join(folder, part.path), part, {
      app,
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

const findApp = (folder) => {
  const [name] = list(folder).filter((entry) => entry.endsWith(".app"))
  if (!name) throw new Error(`No app in ${folder}`)
  return path.join(folder, name)
}

function checkPackage(file, options) {
  if (file.endsWith(".xcarchive"))
    return checkApp(findApp(path.join(file, "Products/Applications")), options)
  if (!file.endsWith(".ipa")) return checkApp(file, options)
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ios-package-"))
  try {
    execFileSync("unzip", ["-q", path.resolve(file), "-d", folder])
    return checkApp(findApp(path.join(folder, "Payload")), options)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
}

function main() {
  const { parseArgs } = require("node:util")
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      watch: { type: "boolean" },
      signed: { type: "boolean" },
      build: { type: "string" },
    },
  })
  if (positionals.length !== 1) {
    console.error(
      "Usage: read-ios-package.js <.app | .xcarchive | .ipa> [--watch] [--signed] [--build <number>]",
    )
    return 2
  }
  const problems = checkPackage(positionals[0], values)
  for (const problem of problems) console.error(`::error::${problem}`)
  if (problems.length === 0) console.log("The iPhone app is complete.")
  return problems.length === 0 ? 0 : 1
}

if (require.main === module) process.exitCode = main()

module.exports = { checkPackage }
