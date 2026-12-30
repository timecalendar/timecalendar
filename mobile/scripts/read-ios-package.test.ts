import plist from "@expo/plist"
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { checkPackage } from "./read-ios-package"

const ID = "com.example.app"
const GROUP = `group.${ID}`
const GROUPS = "com.apple.security.application-groups"
const APP_ID = "application-identifier"
const TEAM_KEY = "com.apple.developer.team-identifier"
const TEAM = "TEAM123456"
const WIDGET = "PlugIns/TimeCalendarWidget.appex"
const WATCH = "Watch/TimeCalendarWatch.app"
const WATCH_WIDGET = `${WATCH}/PlugIns/TimeCalendarWatchWidget.appex`
const ARM64 = 0x0100000c
const ARM64_32 = 0x0200000c
const NEXT_YEAR = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)

type Part = {
  info: Record<string, unknown>
  /** What the program contains beside its entitlements. */
  code?: string
  processors?: number[]
  /** What the signature of each processor says otherwise. */
  signatures?: Record<number, Record<string, unknown>>
  /** What the profile says otherwise, or null for no profile. */
  profile?: { until?: Date; [entitlement: string]: unknown } | null
}

const watchInfo = {
  CFBundleSupportedPlatforms: ["WatchOS"],
  UIDeviceFamily: [4],
  MinimumOSVersion: "10.0",
  ITSAppUsesNonExemptEncryption: false,
}
const widgetInfo = {
  NSExtension: { NSExtensionPointIdentifier: "com.apple.widgetkit-extension" },
}
/** A complete app, with an identifier for each part. */
const PARTS: Record<string, Part & { id: string }> = {
  "": { id: ID, info: {}, code: "RCTBridge hermes", processors: [ARM64] },
  [WIDGET]: { id: `${ID}.TimeCalendarWidget`, info: widgetInfo },
  [WATCH]: {
    id: `${ID}.watchkitapp`,
    info: {
      ...watchInfo,
      WKApplication: true,
      WKCompanionAppBundleIdentifier: ID,
      CFBundleIcons: { CFBundlePrimaryIcon: { CFBundleIconName: "AppIcon" } },
    },
  },
  [WATCH_WIDGET]: {
    id: `${ID}.watchkitapp.widget`,
    info: { ...watchInfo, ...widgetInfo },
  },
}

let folder: string
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "ios-package-test-"))
  jest.spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  jest.restoreAllMocks()
  fs.rmSync(folder, { recursive: true })
})

const words = (...numbers: number[]) => {
  const buffer = Buffer.alloc(4 * numbers.length)
  numbers.forEach((number, index) => buffer.writeUInt32LE(number, 4 * index))
  return buffer
}
const bigWords = (...numbers: number[]) => words(...numbers).swap32()

/** A program for one processor, with its signature at the end. */
function thinProgram(processor: number, code: string, entitlements: object) {
  const is64 = processor === ARM64
  const header = words(
    ...[is64 ? 0xfeedfacf : 0xfeedface, processor, 0, 2, 2, 32, 0],
    ...(is64 ? [0] : []),
  )
  const body = Buffer.from(code.padEnd(64))
  const start = header.length + 32 + body.length
  const list = Buffer.from(plist.build(entitlements as never))
  const requirements = bigWords(0xfade0c01, 12, 0)
  const signature = Buffer.concat([
    bigWords(0xfade0cc0, 48 + list.length, 2, 2, 28, 5, 40),
    requirements,
    bigWords(0xfade7171, 8 + list.length),
    list,
  ])
  return Buffer.concat([
    header,
    words(0x1b, 16, 0, 0), // LC_UUID
    words(0x1d, 16, start, signature.length), // LC_CODE_SIGNATURE
    body,
    signature,
  ])
}

/** One program file for several processors. */
function fatProgram(programs: { processor: number; content: Buffer }[]) {
  let start = 8 + 20 * programs.length
  const parts = programs.map(({ processor, content }) => {
    const part = bigWords(processor, 0, start, content.length, 0)
    start += content.length
    return part
  })
  return Buffer.concat([
    bigWords(0xcafebabe, programs.length),
    ...parts,
    ...programs.map(({ content }) => content),
  ])
}

function privacyManifest(reasons: string[] | string, tracks = false) {
  return plist.build({
    NSPrivacyTracking: tracks,
    NSPrivacyAccessedAPITypes: [
      {
        NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
        NSPrivacyAccessedAPITypeReasons: reasons,
      },
    ],
  })
}

/** Writes an app with these parts, each one changed as asked. */
function writeApp(
  parts: string[],
  changes: Record<string, Partial<Part>> = {},
  app = path.join(folder, "TimeCalendar.app"),
) {
  for (const name of parts) {
    const { id, info, code, processors, signatures, profile } = {
      code: "",
      processors: [ARM64_32, ARM64],
      signatures: {} as NonNullable<Part["signatures"]>,
      profile: {},
      ...PARTS[name]!,
      ...changes[name],
    }
    const entitlements = {
      [APP_ID]: `${TEAM}.${id}`,
      [TEAM_KEY]: TEAM,
      [GROUPS]: [GROUP],
    }
    const part = path.join(app, name)
    fs.mkdirSync(part, { recursive: true })
    const write = (file: string, content: string | Buffer) =>
      fs.writeFileSync(path.join(part, file), content)
    write(
      "Info.plist",
      plist.build({
        CFBundleExecutable: "Program",
        CFBundleIdentifier: id,
        CFBundleShortVersionString: "4.0.0",
        CFBundleVersion: "42",
        ...(name === "" && parts.includes(WATCH) && { HasWatchApp: true }),
        ...PARTS[name]!.info,
        ...info,
      }),
    )
    const programs = processors.map((processor) => ({
      processor,
      content: thinProgram(processor, code, {
        ...entitlements,
        ...signatures[processor],
      }),
    }))
    write(
      "Program",
      programs.length === 1 ? programs[0]!.content : fatProgram(programs),
    )
    write("PrivacyInfo.xcprivacy", privacyManifest(["CA92.1", "1C8F.1"]))
    write("Assets.car", "")
    if (profile) {
      const { until = NEXT_YEAR, ...allowed } = profile
      write(
        "embedded.mobileprovision",
        `\u0000signed${plist.build({
          ExpirationDate: until,
          Entitlements: { ...entitlements, ...allowed },
        } as never)}signed`,
      )
    }
  }
  return app
}

const PHONE_ONLY = ["", WIDGET]
const ALL = Object.keys(PARTS)

it("accepts the app of today, and the one with the watch", () => {
  const today = writeApp(PHONE_ONLY)
  expect(checkPackage(today, { signed: true, build: "42" })).toEqual([])
  const next = writeApp(ALL, {}, path.join(folder, "Next.app"))
  expect(checkPackage(next, { signed: true, watch: true })).toEqual([])
})

it("reads an archive and a signed file", () => {
  const archive = path.join(folder, "TimeCalendar.xcarchive")
  writeApp(
    PHONE_ONLY,
    {},
    path.join(archive, "Products/Applications/TimeCalendar.app"),
  )
  expect(checkPackage(archive)).toEqual([])

  writeApp(PHONE_ONLY, {}, path.join(folder, "Payload/TimeCalendar.app"))
  execFileSync("zip", ["-qr", "TimeCalendar.ipa", "Payload"], { cwd: folder })
  const file = path.join(folder, "TimeCalendar.ipa")
  expect(checkPackage(file, { signed: true })).toEqual([])
  expect(checkPackage(file, { watch: true })).toEqual([
    `${WATCH} is missing`,
    `${WATCH_WIDGET} is missing`,
  ])
})

it("refuses an iPhone app that does not know if it has a watch app", () => {
  const both = writeApp(ALL, { "": { info: { HasWatchApp: undefined } } })
  expect(checkPackage(both, { watch: true })).toEqual([
    "The iPhone app: it has a watch app, and HasWatchApp is undefined",
  ])
  const alone = writeApp(
    PHONE_ONLY,
    { "": { info: { HasWatchApp: true } } },
    path.join(folder, "Alone.app"),
  )
  expect(checkPackage(alone)).toEqual([
    "The iPhone app: it has no watch app, and HasWatchApp is true",
  ])
})

it("refuses a watch app that nobody asked for", () => {
  expect(checkPackage(writeApp(ALL))).toEqual([
    `${WATCH} must not be there`,
    `${WATCH_WIDGET} must not be there`,
  ])
})

it.each<[string, string, Partial<Part>, string]>([
  [
    "another version",
    WATCH_WIDGET,
    { info: { CFBundleVersion: "1" } },
    "CFBundleVersion is 1, and 42 in the iPhone app",
  ],
  [
    "another identifier",
    WATCH,
    { info: { CFBundleIdentifier: `${ID}.other` } },
    `its identifier is ${ID}.other, not ${ID}.watchkitapp`,
  ],
  [
    "the SDK of the iPhone",
    WATCH,
    { info: { CFBundleSupportedPlatforms: ["iPhoneOS"] } },
    "it is not built for the watch",
  ],
  [
    "no program for old watches",
    WATCH_WIDGET,
    { processors: [ARM64] },
    "it is not built for both 32-bit and 64-bit watches",
  ],
  [
    "another iPhone app",
    WATCH,
    { info: { WKCompanionAppBundleIdentifier: `${ID}.dev` } },
    "it does not name the iPhone app",
  ],
  ["no icon", WATCH, { info: { CFBundleIcons: {} } }, "it has no icon"],
  [
    "React Native",
    WATCH,
    { code: "a call to RCTBridge" },
    "it contains React Native",
  ],
  [
    "no App Group for old watches",
    WATCH_WIDGET,
    { signatures: { [ARM64_32]: { [GROUPS]: [] } } },
    `its entitlements for arm64_32 do not have ${GROUP}`,
  ],
  [
    "the name of a longer App Group in its signature",
    WATCH,
    { signatures: { [ARM64]: { [GROUPS]: `${GROUP}.other` } } },
    `its entitlements for arm64 do not have ${GROUP}`,
  ],
  [
    "no App Group for new watches",
    WATCH,
    { signatures: { [ARM64]: { [GROUPS]: undefined } } },
    `its entitlements for arm64 do not have ${GROUP}`,
  ],
  [
    "a signature of another team",
    WATCH,
    { signatures: { [ARM64_32]: { [TEAM_KEY]: "OTHER67890" } } },
    `its signature for arm64_32 says OTHER67890, and its profile ${TEAM}`,
  ],
  [
    "a signature for another part",
    WATCH,
    { signatures: { [ARM64]: { [APP_ID]: `${TEAM}.${ID}` } } },
    `its signature for arm64 says ${TEAM}.${ID}, and its profile ${TEAM}.${ID}.watchkitapp`,
  ],
  [
    "a way to run without the iPhone app",
    WATCH,
    { info: { WKRunsIndependentlyOfCompanionApp: true } },
    "it says that it works without the iPhone app",
  ],
  [
    "a profile without the App Group",
    WIDGET,
    { profile: { [GROUPS]: [] } },
    `its profile does not have ${GROUP}`,
  ],
  [
    "the name of a longer App Group in its profile",
    WATCH_WIDGET,
    { profile: { [GROUPS]: `${GROUP}.other` } },
    `its profile does not have ${GROUP}`,
  ],
  [
    "an old profile",
    WATCH,
    { profile: { until: new Date(0) } },
    "its profile is over",
  ],
])("refuses a part with %s", (_, part, change, problem) => {
  const app = writeApp(ALL, { [part]: change })
  expect(checkPackage(app, { watch: true, signed: true })).toEqual([
    `${part}: ${problem}`,
  ])
})

it.each([undefined, "", 42])(
  "refuses %p as the version of all parts",
  (value) => {
    const info = { CFBundleShortVersionString: value, CFBundleVersion: value }
    const app = writeApp(
      ALL,
      Object.fromEntries(
        ALL.map((part) => [part, { info: { ...PARTS[part]!.info, ...info } }]),
      ),
    )
    expect(checkPackage(app, { watch: true, signed: true })).toEqual([
      "The iPhone app: it has no CFBundleShortVersionString",
      "The iPhone app: it has no CFBundleVersion",
    ])
  },
)

it("refuses the profile of another part", () => {
  const app = writeApp(ALL, {
    [WATCH_WIDGET]: { profile: { [APP_ID]: `${TEAM}.${ID}.watchkitapp` } },
  })
  expect(checkPackage(app, { watch: true, signed: true })).toContain(
    `${WATCH_WIDGET}: its profile is for ${TEAM}.${ID}.watchkitapp, not ${TEAM}.${ID}.watchkitapp.widget`,
  )
})

// Its signature and its profile agree: only the iPhone app says that it is wrong.
it("refuses a part that is all of another team", () => {
  const OTHER = "OTHER67890"
  const other = {
    [APP_ID]: `${OTHER}.${ID}.watchkitapp`,
    [TEAM_KEY]: OTHER,
  }
  const app = writeApp(ALL, {
    [WATCH]: {
      signatures: { [ARM64]: other, [ARM64_32]: other },
      profile: other,
    },
  })
  expect(checkPackage(app, { watch: true, signed: true })).toEqual([
    `${WATCH}: its profile is for ${OTHER}.${ID}.watchkitapp, not ${TEAM}.${ID}.watchkitapp`,
    `${WATCH}: its profile is of the team ${OTHER}, and the one of the iPhone app is of ${TEAM}`,
  ])
})

it.each([
  "Watch/Other.app",
  "PlugIns/TimeCalendarWatch.app",
  "Extensions/Other.appex",
  "Frameworks/Some.framework/PlugIns/Other.appex",
  `${WATCH_WIDGET}/Other.app`,
])("refuses %s, which it does not know", (extra) => {
  const app = writeApp(ALL)
  fs.mkdirSync(path.join(app, extra), { recursive: true })
  expect(checkPackage(app, { watch: true })).toEqual([
    `${extra} must not be there`,
  ])
})

describe("a file that is not a package", () => {
  /** Runs the command, and gives its code and its lines of error. */
  const run = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [path.join(__dirname, "read-ios-package.js"), ...args],
      { encoding: "utf8" },
    )
    return { status, stdout, lines: stderr.trimEnd().split("\n") }
  }
  const zip = (...options: string[]) => {
    execFileSync("zip", ["-qr", ...options, "TimeCalendar.ipa", "Payload"], {
      cwd: folder,
    })
    return path.join(folder, "TimeCalendar.ipa")
  }
  const payload = (name: string) => path.join(folder, "Payload", name)

  it("ends with 0 or 1 for an app that it reads", () => {
    const app = writeApp(PHONE_ONLY)
    expect(run(app).status).toBe(0)
    expect(run(app, "--watch")).toMatchObject({
      status: 1,
      lines: [
        `::error::${WATCH} is missing`,
        `::error::${WATCH_WIDGET} is missing`,
      ],
    })
  })

  it.each([
    [[]],
    [["a.ipa", "b.ipa"]],
    [["a.ipa", "--other"]],
    [["--build"]],
    [["a.ipa", "--build="]],
    [["a.ipa", "--build", "ABC"]],
    [["a.ipa", "--build", "41", "--build", "42"]],
  ])("says how to call it after %j", (args) => {
    expect(run(...args)).toEqual({
      status: 2,
      stdout: "",
      lines: [expect.stringMatching(/^Usage: /)],
    })
  })

  const CUT = "Program is not a complete program"
  const thin = thinProgram(ARM64, "", {
    [APP_ID]: `${TEAM}.${ID}`,
    [TEAM_KEY]: TEAM,
    [GROUPS]: [GROUP],
  })
  const fat = fatProgram([{ processor: ARM64, content: thin }])
  /** The program with another number at a place, from its end when it is negative. */
  const withNumber = (program: Buffer, place: number, number: number) => {
    const changed = Buffer.from(program)
    changed.writeUInt32LE(number, place)
    return changed
  }
  // After a header of 32 bytes: a command of 16, then the one of the signature.
  const SIGNATURE_COMMAND = 48
  const signature = thin.readUInt32LE(SIGNATURE_COMMAND + 8)
  const big = (number: number) => bigWords(number).readUInt32LE(0)

  it.each<[string, Buffer, string]>([
    ["for no processor", bigWords(0xcafebabe, 0), CUT],
    ["with a slice that is too long", withNumber(fat, 20, big(1e6)), CUT],
    ["with an empty slice", withNumber(fat, 20, 0), CUT],
    ["with a cut table", fat.subarray(0, 20), CUT],
    ["with a cut signature", thin.subarray(0, -1), CUT],
    ["with commands that are too long", withNumber(thin, 20, 1e6), CUT],
    ["with a command of no length", withNumber(thin, 36, 0), CUT],
    [
      "with a command outside the others",
      withNumber(thin, SIGNATURE_COMMAND + 4, 17),
      CUT,
    ],
    [
      "with an empty signature",
      withNumber(thin, SIGNATURE_COMMAND + 12, 0),
      CUT,
    ],
    [
      "with a signature longer than its place",
      withNumber(thin, signature + 4, big(1e6)),
      CUT,
    ],
    [
      "with entitlements longer than the signature",
      withNumber(thin, signature + 44, big(1e6)),
      CUT,
    ],
    [
      "with a table of 64 bits",
      Buffer.concat([bigWords(0xcafebabf, 1), Buffer.alloc(64)]),
      "Program has a table of 64 bits, which this script does not read",
    ],
  ])("refuses a program %s", (_, program, reason) => {
    for (const part of PHONE_ONLY) {
      const app = writeApp(ALL)
      fs.writeFileSync(path.join(app, part, "Program"), program)
      expect(run(app, "--signed", "--watch")).toMatchObject({
        status: 2,
        lines: [`::error::Cannot read ${app}: ${reason}`],
      })
    }
  })

  it.each<[string, () => string, string]>([
    [
      "that does not exist",
      () => path.join(folder, "None.ipa"),
      "unzip cannot open it",
    ],
    ["of another kind", () => __filename, "it is not an .app"],
    [
      "that is not a zip",
      () => {
        fs.writeFileSync(path.join(folder, "Text.ipa"), "text")
        return path.join(folder, "Text.ipa")
      },
      "unzip cannot open it",
    ],
    [
      "without an app",
      () => {
        fs.mkdirSync(payload("Empty"), { recursive: true })
        return zip()
      },
      "it must have one app, in Payload, and it has none",
    ],
    [
      "with two apps",
      () => {
        writeApp(PHONE_ONLY, {}, payload("One.app"))
        writeApp(PHONE_ONLY, {}, payload("Two.app"))
        return zip()
      },
      "it has Payload/One.app, Payload/Two.app",
    ],
    [
      "with its app in another folder",
      () => {
        writeApp(PHONE_ONLY, {}, payload("Deep/One.app"))
        return zip()
      },
      "it has Payload/Deep/One.app",
    ],
    [
      "with a program that is text",
      () => {
        const app = writeApp(PHONE_ONLY, {}, payload("One.app"))
        fs.writeFileSync(path.join(app, "Program"), "x".repeat(99))
        return zip()
      },
      "Program is not a program",
    ],
    [
      "with a link to the system",
      () => {
        const app = writeApp(PHONE_ONLY, {}, payload("One.app"))
        fs.symlinkSync(__dirname, path.join(app, "Outside"))
        return zip("-y")
      },
      "Payload/One.app/Outside is a link that leaves the package",
    ],
    [
      "with a link to the folder above",
      () => {
        writeApp(PHONE_ONLY, {}, payload("One.app"))
        fs.symlinkSync("../..", payload("Above"))
        return zip("-y")
      },
      "Payload/Above is a link that leaves the package",
    ],
  ])("says in one line what is wrong with one %s", (_, make, reason) => {
    expect(run(make())).toEqual({
      status: 2,
      stdout: "",
      lines: [expect.stringContaining(reason)],
    })
  })

  it("accepts a link inside the package", () => {
    const app = writeApp(PHONE_ONLY, {}, payload("One.app"))
    fs.symlinkSync("PrivacyInfo.xcprivacy", path.join(app, "Same"))
    expect(run(zip("-y")).status).toBe(0)
  })
})

it("asks every part inside the iPhone app for its privacy manifest", () => {
  for (const part of [WIDGET, WATCH, WATCH_WIDGET]) {
    const app = writeApp(
      ALL,
      {},
      path.join(folder, `${path.basename(part)}.x.app`),
    )
    fs.rmSync(path.join(app, part, "PrivacyInfo.xcprivacy"))
    expect(checkPackage(app, { watch: true })).toEqual([
      `${part}: it has no privacy manifest`,
    ])
  }
})

it.each([
  ["not a property list", "its privacy manifest cannot be read"],
  ["", "its privacy manifest cannot be read"],
  [
    privacyManifest(["CA92.1"]),
    "its privacy manifest does not give 1C8F.1 for UserDefaults",
  ],
  [
    privacyManifest("1C8F.1"),
    "its privacy manifest does not give its reasons as lists",
  ],
  [
    plist.build({ NSPrivacyTracking: false, NSPrivacyAccessedAPITypes: {} }),
    "its privacy manifest does not give its reasons as lists",
  ],
  [
    privacyManifest(["1C8F.1"], true),
    "its privacy manifest does not say that it does not track",
  ],
])("reads the privacy manifest of the widget: %#", (content, problem) => {
  const app = writeApp(PHONE_ONLY)
  fs.writeFileSync(path.join(app, WIDGET, "PrivacyInfo.xcprivacy"), content)
  expect(checkPackage(app, {})).toEqual([`${WIDGET}: ${problem}`])
})

it("asks for a profile only in a signed file", () => {
  const app = writeApp(ALL, { [WATCH]: { profile: null } })
  expect(checkPackage(app, { watch: true })).toEqual([])
  expect(checkPackage(app, { watch: true, signed: true })).toContain(
    `${WATCH}: it has no profile`,
  )
})

it("refuses another build number than the one that was asked for", () => {
  expect(checkPackage(writeApp(["", WIDGET]), { build: "43" })).toEqual([
    "The iPhone app: its build number is 42, not 43",
    `${WIDGET}: its build number is 42, not 43`,
  ])
})
