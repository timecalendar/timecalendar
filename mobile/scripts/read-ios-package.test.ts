import plist from "@expo/plist"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { checkPackage } from "./read-ios-package"

const ID = "com.example.app"
const GROUP = `group.${ID}`
const GROUPS = "com.apple.security.application-groups"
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
  groups?: string[]
  profile?: { id: string; groups: string[]; until: Date } | null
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
  "": { id: ID, info: {}, code: "RCTBridge hermes" },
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

/** The start of a program made for these processors. */
function header(processors: number[]): Buffer {
  const head = Buffer.alloc(8 + 20 * processors.length)
  head.writeUInt32BE(0xcafebabe)
  head.writeUInt32BE(processors.length, 4)
  processors.forEach((number, index) =>
    head.writeUInt32BE(number, 8 + 20 * index),
  )
  return head
}

/** The entitlements as a signature holds them. */
function signature(groups: string[]): Buffer {
  const content = Buffer.from(plist.build({ [GROUPS]: groups }))
  const head = Buffer.alloc(8)
  head.writeUInt32BE(0xfade7171)
  head.writeUInt32BE(content.length + 8, 4)
  return Buffer.concat([head, content])
}

/** Writes an app with these parts, each one changed as asked. */
function writeApp(
  parts: string[],
  changes: Record<string, Partial<Part>> = {},
  app = path.join(folder, "TimeCalendar.app"),
) {
  for (const name of parts) {
    const {
      id,
      info,
      code = "",
      processors = [ARM64_32, ARM64],
      groups = [GROUP],
    } = {
      ...PARTS[name]!,
      ...changes[name],
    }
    const profile =
      changes[name]?.profile === undefined
        ? { id: `TEAM123456.${id}`, groups: [GROUP], until: NEXT_YEAR }
        : changes[name].profile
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
        ...PARTS[name]!.info,
        ...info,
      }),
    )
    // Two processors, so two signatures.
    write(
      "Program",
      Buffer.concat([
        header(processors),
        Buffer.from([0xfa, 0xde, 0x71, 0x71, 0, 0]),
        Buffer.from(code),
        signature(groups),
        signature(groups),
      ]),
    )
    write("PrivacyInfo.xcprivacy", "")
    write("Assets.car", "")
    if (profile)
      write(
        "embedded.mobileprovision",
        `\u0000signed${plist.build({
          ExpirationDate: profile.until,
          Entitlements: {
            "application-identifier": profile.id,
            [GROUPS]: profile.groups,
          },
        })}signed`,
      )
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
    "no App Group",
    WATCH_WIDGET,
    { groups: [] },
    `its entitlements do not have ${GROUP}`,
  ],
  [
    "the profile of another part",
    WATCH_WIDGET,
    {
      profile: {
        id: `TEAM123456.${ID}.watchkitapp`,
        groups: [GROUP],
        until: NEXT_YEAR,
      },
    },
    `its profile is not for ${ID}.watchkitapp.widget`,
  ],
  [
    "a profile without the App Group",
    WIDGET,
    {
      profile: {
        id: `TEAM123456.${ID}.TimeCalendarWidget`,
        groups: [],
        until: NEXT_YEAR,
      },
    },
    `its profile does not have ${GROUP}`,
  ],
  [
    "an old profile",
    WATCH,
    {
      profile: {
        id: `TEAM123456.${ID}.watchkitapp`,
        groups: [GROUP],
        until: new Date(0),
      },
    },
    "its profile is over",
  ],
])("refuses a part with %s", (_, part, change, problem) => {
  const app = writeApp(ALL, { [part]: change })
  expect(checkPackage(app, { watch: true, signed: true })).toEqual([
    `${part}: ${problem}`,
  ])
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
