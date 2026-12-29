import plist from "@expo/plist"
import type { ExpoConfig } from "expo/config"
import { compileModsAsync, IOSConfig } from "expo/config-plugins"
import fs from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import channels from "./channels.json"

type Reference = { value: string; comment: string }
type XcodeObject = Record<string, unknown> & {
  buildSettings: Record<string, unknown>
  children: Reference[]
  files: Reference[]
  dependencies: Reference[]
  buildPhases: Reference[]
  buildConfigurations: Reference[]
}
type XcodeProject = {
  parseSync(): XcodeProject
  writeSync(): string
  getFirstTarget(): { firstTarget: XcodeObject }
  getFirstProject(): { firstProject: Record<string, Reference[]> }
  hash: { project: { objects: Record<string, Record<string, XcodeObject>> } }
}
type Files = Record<string, string[]>

/* eslint-disable @typescript-eslint/no-require-imports */
const xcode = require("xcode") as { project(path: string): XcodeProject }
const withScheduleWidget =
  require("../modules/schedule-widget/app.plugin") as ((
    config: ExpoConfig,
  ) => ExpoConfig) & {
    addWidgetExtensionTarget(
      project: XcodeProject,
      options: { bundleIdentifier: string; swiftFiles: string[] },
    ): XcodeProject
  }
const releaseConfig =
  require("../mobile-release.config.json") as typeof import("../mobile-release.config.json")
const plugin = require("./app.plugin") as ((
  config: ExpoConfig,
) => ExpoConfig & { mods?: Record<string, Record<string, unknown>> }) & {
  PARTS: { target: string; bundleSuffix: string }[]
  addWatchTargets(
    project: XcodeProject,
    options: { bundleIdentifier: string; files: Files },
  ): XcodeProject
  findTarget(project: XcodeProject, name: string): XcodeObject | undefined
  listWatchFiles(): Promise<Files>
  writeWatchFiles(root: string, options: Record<string, string>): Promise<void>
}
/* eslint-enable @typescript-eslint/no-require-imports */

const FIXTURE = join(__dirname, "../plugins/__fixtures__/sdk58/project.pbxproj")
const APP = "TimeCalendarWatch"
const WIDGET = "TimeCalendarWatchWidget"
const BUNDLE_ID = "com.example.app"
const FILES: Files = {
  [APP]: ["App.swift", "Days/DayList.swift", "Assets.xcassets"],
  [WIDGET]: ["Widget.swift", "PrivacyInfo.xcprivacy"],
}

const loadProject = () => xcode.project(FIXTURE).parseSync()
const addWatch = (project: XcodeProject) =>
  plugin.addWatchTargets(project, { bundleIdentifier: BUNDLE_ID, files: FILES })
const addPhoneWidget = (project: XcodeProject) =>
  withScheduleWidget.addWidgetExtensionTarget(project, {
    bundleIdentifier: BUNDLE_ID,
    swiftFiles: ["ScheduleWidget.swift"],
  })
const get = (project: XcodeProject, isa: string, key: unknown) =>
  project.hash.project.objects[isa]![key as string]!
const namesOf = (references: Reference[]) =>
  references.map(({ comment }) => comment)

function phaseOf(project: XcodeProject, target: XcodeObject, name: string) {
  const phase = target.buildPhases.find(({ comment }) => comment === name)!
  const isa = name.startsWith("Embed")
    ? "PBXCopyFilesBuildPhase"
    : `PBX${name}BuildPhase`
  return get(project, isa, phase.value)
}

/** The names of the targets that this one builds first. */
const dependenciesOf = (project: XcodeProject, target: XcodeObject) =>
  target.dependencies.map(({ value }) => {
    const dependency = get(project, "PBXTargetDependency", value)
    const { name } = get(project, "PBXNativeTarget", dependency.target)
    return String(name).replaceAll('"', "")
  })

const settingsOf = (project: XcodeProject, target: XcodeObject) =>
  get(
    project,
    "XCConfigurationList",
    target.buildConfigurationList,
  ).buildConfigurations.map(
    ({ value }) => get(project, "XCBuildConfiguration", value).buildSettings,
  )

async function withFolder(run: (folder: string) => Promise<void>) {
  const folder = fs.mkdtempSync(join(tmpdir(), "watch-app-"))
  try {
    await run(folder)
  } finally {
    fs.rmSync(folder, { recursive: true })
  }
}

describe("the generated project", () => {
  // The order of the plugins in app.config.ts must not matter.
  it.each([
    ["before", (project: XcodeProject) => addPhoneWidget(addWatch(project))],
    ["after", (project: XcodeProject) => addWatch(addPhoneWidget(project))],
  ])(
    "puts each part in its place when the watch is added %s the widget of the iPhone",
    (_, add) => {
      const project = add(loadProject())
      const phone = project.getFirstTarget().firstTarget
      const app = plugin.findTarget(project, APP)!
      const widget = plugin.findTarget(project, WIDGET)!

      expect(phone.name).toBe("HelloWorld")
      expect([...dependenciesOf(project, phone)].sort()).toEqual([
        APP,
        "TimeCalendarWidget",
      ])
      expect(dependenciesOf(project, app)).toEqual([WIDGET])
      expect(dependenciesOf(project, widget)).toEqual([])

      const inPhone = phaseOf(project, phone, "Embed Watch Content")
      expect(inPhone).toMatchObject({
        dstPath: '"$(CONTENTS_FOLDER_PATH)/Watch"',
        dstSubfolderSpec: 16,
      })
      expect(namesOf(inPhone.files)).toEqual([
        `${APP}.app in Embed Watch Content`,
      ])
      const inWatch = phaseOf(project, app, "Embed Foundation Extensions")
      expect(inWatch).toMatchObject({ dstPath: '""', dstSubfolderSpec: 13 })
      expect(namesOf(inWatch.files)).toEqual([
        `${WIDGET}.appex in Embed Foundation Extensions`,
      ])

      // Before the scripts of React Native and CocoaPods, or Xcode finds a cycle.
      const phases = namesOf(phone.buildPhases)
      const start = phases.indexOf("Resources") + 1
      expect(phases.slice(start, start + 2).sort()).toEqual([
        "Embed Foundation Extensions",
        "Embed Watch Content",
      ])
      expect(phases[start + 2]).toBe("Bundle React Native code and images")

      // Xcode calls a project malformed when two targets share a file.
      const files = Object.values(project.hash.project.objects.PBXGroup!)
        .flatMap(({ children = [] }) => children)
        .map(({ value }) => value)
      expect(files).toHaveLength(new Set(files).size)
    },
  )

  it("builds both targets for the watch, with the versions of the iPhone app", () => {
    const project = addWatch(loadProject())
    const app = plugin.findTarget(project, APP)!
    const widget = plugin.findTarget(project, WIDGET)!
    expect(app.productType).toBe('"com.apple.product-type.application"')
    expect(widget.productType).toBe('"com.apple.product-type.app-extension"')

    for (const [target, bundleId] of [
      [app, `"${BUNDLE_ID}.watchkitapp"`],
      [widget, `"${BUNDLE_ID}.watchkitapp.widget"`],
    ] as const) {
      const configurations = settingsOf(project, target)
      expect(configurations).toHaveLength(2)
      for (const settings of configurations)
        expect(settings).toMatchObject({
          CODE_SIGN_ENTITLEMENTS: `${target.name}/${target.name}.entitlements`,
          CURRENT_PROJECT_VERSION: 1,
          INFOPLIST_FILE: `${target.name}/Info.plist`,
          MARKETING_VERSION: "1.0",
          PRODUCT_BUNDLE_IDENTIFIER: bundleId,
          SDKROOT: "watchos",
          SKIP_INSTALL: "YES",
          TARGETED_DEVICE_FAMILY: 4,
          WATCHOS_DEPLOYMENT_TARGET: "10.0",
        })
    }
    expect(settingsOf(project, app)[1]).toHaveProperty(
      "ASSETCATALOG_COMPILER_APPICON_NAME",
      "AppIcon",
    )
  })

  it("builds the files of each folder, and no property list", () => {
    const project = addWatch(loadProject())
    const app = plugin.findTarget(project, APP)!
    const widget = plugin.findTarget(project, WIDGET)!
    const built = (target: XcodeObject, phase: string) =>
      namesOf(phaseOf(project, target, phase).files)
    expect(built(app, "Sources")).toEqual([
      "App.swift in Sources",
      "DayList.swift in Sources",
    ])
    expect(built(app, "Resources")).toEqual(["Assets.xcassets in Resources"])
    expect(built(widget, "Sources")).toEqual(["Widget.swift in Sources"])
    expect(built(widget, "Resources")).toEqual([
      "PrivacyInfo.xcprivacy in Resources",
    ])
    const paths = Object.values(project.hash.project.objects.PBXFileReference!)
    expect(paths).toContainEqual(
      expect.objectContaining({ path: `"${APP}/Days/DayList.swift"` }),
    )
  })

  it("links the library of core/ to both targets", () => {
    const project = addWatch(loadProject())
    const manifest = fs.readFileSync(
      join(__dirname, "core/Package.swift"),
      "utf8",
    )
    const library = /\.library\(name: "(\w+)"/.exec(manifest)![1]!
    const [reference, ...others] =
      project.getFirstProject().firstProject.packageReferences!
    expect(others).toEqual([])
    expect(
      get(project, "XCLocalSwiftPackageReference", reference!.value),
    ).toMatchObject({ relativePath: '"../watch/core"' })
    for (const name of [APP, WIDGET]) {
      const target = plugin.findTarget(project, name)!
      expect(namesOf(target.packageProductDependencies as Reference[])).toEqual(
        [library],
      )
      expect(namesOf(phaseOf(project, target, "Frameworks").files)).toEqual([
        `${library} in Frameworks`,
      ])
    }
  })

  it("is written once, and read back", async () => {
    const project = addWatch(loadProject())
    const once = project.writeSync()
    expect(addWatch(project).writeSync()).toBe(once)
    await withFolder(async (folder) => {
      const file = join(folder, "project.pbxproj")
      fs.writeFileSync(file, once)
      const again = xcode.project(file).parseSync()
      expect(addWatch(again).writeSync()).toBe(once)
    })
  })
})

// `prebuild --no-clean`: Expo changes the project that the last run left.
describe("a second prebuild of the same project", () => {
  const CONFIG: ExpoConfig = {
    name: "HelloWorld",
    slug: "hello",
    icon: join(__dirname, "../assets/images/icon.png"),
    ios: { bundleIdentifier: BUNDLE_ID, supportsTablet: true },
  }

  /**
   * Runs the mods as Expo does, with the plugin of the iPhone widget, in the order of
   * app.config.ts, and the one that sets the devices of each target.
   */
  async function prebuild(root: string, ios: ExpoConfig["ios"] = {}) {
    const config = { ...CONFIG, ios: { ...CONFIG.ios, ...ios } }
    await compileModsAsync(
      IOSConfig.DeviceFamily.withDeviceFamily(
        withScheduleWidget(plugin(config)),
      ),
      { projectRoot: root, platforms: ["ios"] },
    )
    const file = join(root, "ios/HelloWorld.xcodeproj/project.pbxproj")
    return { file, text: fs.readFileSync(file, "utf8") }
  }

  const withProject = (run: (root: string) => Promise<void>) =>
    withFolder(async (root) => {
      fs.mkdirSync(join(root, "ios/HelloWorld.xcodeproj"), { recursive: true })
      fs.mkdirSync(join(root, "ios/HelloWorld"))
      fs.writeFileSync(join(root, "ios/HelloWorld/AppDelegate.swift"), "")
      fs.writeFileSync(join(root, "ios/HelloWorld/Info.plist"), plist.build({}))
      fs.copyFileSync(
        FIXTURE,
        join(root, "ios/HelloWorld.xcodeproj/project.pbxproj"),
      )
      await run(root)
    })

  it("gives the same project", () =>
    withProject(async (root) => {
      const first = await prebuild(root)
      const { file, text } = await prebuild(root)
      expect(text).toBe(first.text)
      const project = xcode.project(file).parseSync()
      for (const name of [APP, WIDGET])
        for (const settings of settingsOf(
          project,
          plugin.findTarget(project, name)!,
        ))
          expect(settings.TARGETED_DEVICE_FAMILY).toBe(4)
    }))

  it("tells the iPhone app that it has a watch app", () =>
    withProject(async (root) => {
      await prebuild(root)
      const file = join(root, "ios/HelloWorld/Info.plist")
      expect(plist.parse(fs.readFileSync(file, "utf8"))).toHaveProperty(
        "HasWatchApp",
        true,
      )
    }))

  it("follows another identifier", () =>
    withProject(async (root) => {
      await prebuild(root)
      const { text } = await prebuild(root, {
        bundleIdentifier: "com.example.other",
      })
      expect(text).toContain('"com.example.other.watchkitapp.widget"')
      expect(text).not.toContain(`"${BUNDLE_ID}.watchkitapp`)
    }))

  it("follows the files", () => {
    const project = addWatch(loadProject())
    plugin.addWatchTargets(project, {
      bundleIdentifier: BUNDLE_ID,
      files: { ...FILES, [APP]: ["App.swift", "New.swift"] },
    })
    const app = plugin.findTarget(project, APP)!
    expect(namesOf(phaseOf(project, app, "Sources").files)).toEqual([
      "App.swift in Sources",
      "New.swift in Sources",
    ])
    expect(project.writeSync()).not.toContain("DayList.swift")
  })
})

describe("the files of the targets", () => {
  it("lists what the folders contain", async () => {
    const files = await plugin.listWatchFiles()
    expect(files[APP]).toEqual(
      expect.arrayContaining([
        "Assets.xcassets",
        "PrivacyInfo.xcprivacy",
        "TimeCalendarWatchApp.swift",
      ]),
    )
    expect(files[WIDGET]).toEqual(
      expect.arrayContaining([
        "PrivacyInfo.xcprivacy",
        "TimeCalendarWatchWidget.swift",
      ]),
    )
  })

  it("writes what the App Store asks of each part", () =>
    withFolder(async (folder) => {
      const icon = join(__dirname, "../assets/images/icon.png")
      await plugin.writeWatchFiles(folder, {
        displayName: "TimeCalendar",
        bundleIdentifier: BUNDLE_ID,
        version: "4.0.0",
        buildNumber: "7",
        icon,
      })
      const read = (...names: string[]) =>
        plist.parse(fs.readFileSync(join(folder, ...names), "utf8")) as Record<
          string,
          unknown
        >
      for (const name of [APP, WIDGET]) {
        expect(read(name, "Info.plist")).toMatchObject({
          CFBundleShortVersionString: "4.0.0",
          CFBundleVersion: "7",
          ITSAppUsesNonExemptEncryption: false,
          TCScheduleWidgetAppGroup: "group.com.example.app",
        })
        expect(read(name, `${name}.entitlements`)).toEqual({
          "com.apple.security.application-groups": ["group.com.example.app"],
        })
        expect(read(name, "PrivacyInfo.xcprivacy")).toMatchObject({
          NSPrivacyTracking: false,
        })
      }
      const app = read(APP, "Info.plist")
      expect(app).toMatchObject({
        WKApplication: true,
        WKCompanionAppBundleIdentifier: BUNDLE_ID,
      })
      expect(app).not.toHaveProperty("NSExtension")
      expect(read(WIDGET, "Info.plist")).toMatchObject({
        NSExtension: {
          NSExtensionPointIdentifier: "com.apple.widgetkit-extension",
        },
      })
      const iconSet = join(folder, APP, "Assets.xcassets/AppIcon.appiconset")
      const { images } = JSON.parse(
        fs.readFileSync(join(iconSet, "Contents.json"), "utf8"),
      ) as { images: { filename: string }[] }
      expect(
        fs
          .readFileSync(join(iconSet, images[0]!.filename))
          .equals(fs.readFileSync(icon)),
      ).toBe(true)
    }))

  it("changes the iPhone project only", () => {
    const { mods } = plugin({
      name: "TimeCalendar",
      slug: "timecalendar",
      icon: "./icon.png",
      ios: { bundleIdentifier: BUNDLE_ID },
    })
    expect(Object.keys(mods!)).toEqual(["ios"])
  })
})

// The release tool signs the targets of this list, and no other.
describe("the channels", () => {
  it("are the ones of the releases", () => {
    expect(Object.keys(channels).sort()).toEqual(
      Object.keys(releaseConfig.channels).sort(),
    )
  })

  it.each(Object.entries(releaseConfig.channels))(
    "sign the watch app in %s if it is in the build, and only then",
    (channel, { ios }) => {
      const parts = plugin.PARTS.map(({ target, bundleSuffix }) => ({
        target,
        bundleIdentifier: `${ios.bundleIdentifier}.${bundleSuffix}`,
      }))
      const signed = ios.extensions.filter(({ target }) =>
        parts.some((part) => part.target === target),
      )
      expect(signed).toEqual(
        channels[channel as keyof typeof channels] ? parts : [],
      )
    },
  )
})
