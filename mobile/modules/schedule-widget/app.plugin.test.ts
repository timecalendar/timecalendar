import plist from "@expo/plist"
import type { ExpoConfig } from "expo/config"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
// eslint-disable-next-line @typescript-eslint/no-require-imports
const xcode = require("xcode") as {
  project(path: string): XcodeProject
}

type XcodeObject = Record<string, unknown> & {
  buildSettings?: Record<string, string>
  files?: { value: string; comment: string }[]
  dependencies?: { value: string }[]
  buildPhases?: { value: string; comment: string }[]
  dstSubfolderSpec?: number
  productType?: string
  name?: string
}
type XcodeProject = {
  parseSync(): XcodeProject
  writeSync(): string
  getFirstTarget(): { uuid: string; firstTarget: XcodeObject }
  pbxXCConfigurationList(): Record<
    string,
    { buildConfigurations: { value: string }[] }
  >
  pbxXCBuildConfigurationSection(): Record<string, XcodeObject>
  hash: { project: { objects: Record<string, Record<string, XcodeObject>> } }
}
type ModConfig = ExpoConfig & {
  mods?: { ios?: Record<string, unknown>; android?: Record<string, unknown> }
}
type Strings = {
  resources: { string?: { $: Record<string, string>; _: string }[] }
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require("./app.plugin") as ((
  config: ExpoConfig,
  options?: { ios?: boolean },
) => ModConfig) & {
  TARGET_NAME: string
  appGroupFor(bundleIdentifier: string): string
  addAppGroup(
    entitlements: Record<string, unknown>,
    group: string,
  ): Record<string, unknown>
  extensionInfoPlist(options: Record<string, string>): Record<string, unknown>
  writeExtensionFiles(
    root: string,
    options: Record<string, string>,
  ): Promise<void>
  addWidgetExtensionTarget(
    project: XcodeProject,
    options: { bundleIdentifier: string; swiftFiles: string[] },
  ): XcodeProject
  setSchemeString(strings: Strings, scheme: string): Strings
  findWidgetTarget(project: XcodeProject): XcodeObject | undefined
}

const FIXTURE = join(
  __dirname,
  "../../plugins/__fixtures__/sdk58/project.pbxproj",
)
const SWIFT_FILES = ["ScheduleWidget.swift", "ScheduleWidgetViews.swift"]
const GROUPS = "com.apple.security.application-groups"

const baseConfig = (bundleIdentifier: string, scheme: string): ExpoConfig => ({
  name: "TimeCalendar",
  slug: "timecalendar",
  scheme,
  ios: { bundleIdentifier },
})

function loadFixture(): XcodeProject {
  return xcode.project(FIXTURE).parseSync()
}

function targetConfigurations(project: XcodeProject, target: XcodeObject) {
  const list =
    project.pbxXCConfigurationList()[target.buildConfigurationList as string]
  const configurations = project.pbxXCBuildConfigurationSection()
  return (list?.buildConfigurations ?? []).map(
    ({ value }) => configurations[value]!,
  )
}

describe("schedule-widget app.plugin", () => {
  it("derives one App Group per bundle identifier so variants never share a snapshot", () => {
    expect(plugin.appGroupFor("com.example.app")).toBe("group.com.example.app")
    expect(plugin.appGroupFor("com.example.app.dev")).toBe(
      "group.com.example.app.dev",
    )
  })

  it("adds the App Group to existing entitlements, once", () => {
    const once = plugin.addAppGroup(
      { "aps-environment": "production" },
      "group.com.example.app",
    )
    expect(once).toEqual({
      "aps-environment": "production",
      [GROUPS]: ["group.com.example.app"],
    })
    expect(plugin.addAppGroup(once, "group.com.example.app")).toEqual(once)
  })

  it("registers the iOS and Android mods", () => {
    const config = plugin(baseConfig("com.example.app.dev", "timecalendar-dev"))
    expect(config.mods?.ios?.entitlements).toBeDefined()
    expect(config.mods?.ios?.infoPlist).toBeDefined()
    expect(config.mods?.ios?.xcodeproj).toBeDefined()
    expect(config.mods?.ios?.dangerous).toBeDefined()
    expect(config.mods?.android?.strings).toBeDefined()
  })

  it("can leave iOS untouched", () => {
    const config = plugin(baseConfig("com.example.app", "timecalendar"), {
      ios: false,
    })
    expect(config.mods?.ios).toBeUndefined()
    expect(config.mods?.android?.strings).toBeDefined()
  })

  it("adds the WidgetKit extension target embedded in the app", () => {
    const project = plugin.addWidgetExtensionTarget(loadFixture(), {
      bundleIdentifier: "com.example.app",
      swiftFiles: SWIFT_FILES,
    })
    const target = plugin.findWidgetTarget(project)!
    expect(target.productType).toBe('"com.apple.product-type.app-extension"')

    const objects = project.hash.project.objects
    const sources =
      objects.PBXSourcesBuildPhase![
        target.buildPhases!.find((phase) => phase.comment === "Sources")!.value
      ]!
    // xcode quotes reused file names inside build-phase comments (cosmetic).
    expect(
      sources.files!.map((file) => file.comment.replaceAll('"', "")),
    ).toEqual(SWIFT_FILES.map((name) => `${name} in Sources`))

    // In the widget, and in no other target: the app has its own.
    const resources =
      objects.PBXResourcesBuildPhase![
        target.buildPhases!.find((phase) => phase.comment === "Resources")!
          .value
      ]!
    expect(resources.files!.map((file) => file.comment)).toEqual([
      "PrivacyInfo.xcprivacy in Resources",
    ])
    const { fileRef } = objects.PBXBuildFile![resources.files![0]!.value]!
    expect(objects.PBXFileReference![fileRef as string]).toMatchObject({
      path: "PrivacyInfo.xcprivacy",
      lastKnownFileType: "text.xml",
    })
    expect(
      Object.values(objects.PBXGroup!).filter((group) =>
        (group.children as { value: string }[] | undefined)?.some(
          ({ value }) => value === fileRef,
        ),
      ),
    ).toEqual([expect.objectContaining({ path: "TimeCalendarWidget" })])

    for (const configuration of targetConfigurations(project, target)) {
      expect(configuration.buildSettings).toMatchObject({
        PRODUCT_BUNDLE_IDENTIFIER: '"com.example.app.TimeCalendarWidget"',
        INFOPLIST_FILE: "TimeCalendarWidget/Info.plist",
        CODE_SIGN_ENTITLEMENTS:
          "TimeCalendarWidget/TimeCalendarWidget.entitlements",
        IPHONEOS_DEPLOYMENT_TARGET: "16.4",
        SKIP_INSTALL: "YES",
      })
    }

    // The host app embeds the .appex in PlugIns and builds it first.
    const host = project.getFirstTarget().firstTarget
    const embed = Object.values(objects.PBXCopyFilesBuildPhase!).find(
      (phase) => typeof phase === "object" && phase.dstSubfolderSpec === 13,
    )!
    expect(embed.files!.map((file) => file.comment)).toEqual([
      "TimeCalendarWidget.appex in Copy Files",
    ])
    expect(embed.name).toBe('"Embed Foundation Extensions"')
    // Right after Resources, before the React Native / CocoaPods script
    // phases, so Xcode finds no build cycle.
    const phases = host.buildPhases!.map((phase) => phase.comment)
    const embedIndex = phases.indexOf("Embed Foundation Extensions")
    expect(phases[embedIndex - 1]).toBe("Resources")
    expect(
      phases.indexOf("Bundle React Native code and images"),
    ).toBeGreaterThan(embedIndex)
    expect(host.dependencies).toHaveLength(1)
    const productRef =
      objects.PBXFileReference![target.productReference as string]!
    expect(productRef.path).toBe('"TimeCalendarWidget.appex"')

    // Plists are build settings, not build files.
    const buildFileComments = Object.entries(objects.PBXBuildFile!)
      .filter(([key]) => key.endsWith("_comment"))
      .map(([, comment]) => comment as unknown as string)
    expect(
      buildFileComments.some((comment) => comment.includes("entitlements")),
    ).toBe(false)
  })

  it("is idempotent and writes a project xcode can parse back", () => {
    const project = loadFixture()
    plugin.addWidgetExtensionTarget(project, {
      bundleIdentifier: "com.example.app",
      swiftFiles: SWIFT_FILES,
    })
    const once = project.writeSync()
    plugin.addWidgetExtensionTarget(project, {
      bundleIdentifier: "com.example.app",
      swiftFiles: SWIFT_FILES,
    })
    expect(project.writeSync()).toBe(once)

    const root = mkdtempSync(join(tmpdir(), "schedule-widget-pbx-"))
    try {
      const path = join(root, "project.pbxproj")
      writeFileSync(path, once)
      const reparsed = xcode.project(path).parseSync()
      expect(plugin.findWidgetTarget(reparsed)).toBeDefined()
      plugin.addWidgetExtensionTarget(reparsed, {
        bundleIdentifier: "com.example.app",
        swiftFiles: SWIFT_FILES,
      })
      expect(reparsed.writeSync()).toBe(once)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("adds the privacy manifest once to a widget made before it existed", () => {
    const options = {
      bundleIdentifier: "com.example.app",
      swiftFiles: SWIFT_FILES,
    }
    const project = plugin.addWidgetExtensionTarget(loadFixture(), options)
    const objects = project.hash.project.objects
    const phase = plugin
      .findWidgetTarget(project)!
      .buildPhases!.find(({ comment }) => comment === "Resources")!
    const resources = objects.PBXResourcesBuildPhase![phase.value]!
    const group = Object.values(objects.PBXGroup!).find(
      ({ path }) => path === "TimeCalendarWidget",
    ) as { children: { comment: string }[] }
    const manifests = () =>
      group.children.filter(
        ({ comment }) => comment === "PrivacyInfo.xcprivacy",
      )

    resources.files = []
    group.children = group.children.filter(
      (child) => !manifests().includes(child),
    )
    plugin.addWidgetExtensionTarget(project, options)
    plugin.addWidgetExtensionTarget(project, options)
    expect(resources.files).toHaveLength(1)
    expect(manifests()).toHaveLength(1)
  })

  it("writes the extension sources, Info.plist and entitlements", async () => {
    const root = mkdtempSync(join(tmpdir(), "schedule-widget-ios-"))
    try {
      await plugin.writeExtensionFiles(root, {
        displayName: "TimeCalendar (Dev)",
        appGroup: "group.com.example.app.dev",
        scheme: "timecalendar-dev",
        version: "4.0.0",
        buildNumber: "7",
      })
      const dir = join(root, plugin.TARGET_NAME)
      const info = plist.parse(
        readFileSync(join(dir, "Info.plist"), "utf8"),
      ) as Record<string, unknown>
      expect(info).toMatchObject({
        CFBundleShortVersionString: "4.0.0",
        CFBundleVersion: "7",
        NSExtension: {
          NSExtensionPointIdentifier: "com.apple.widgetkit-extension",
        },
        TCScheduleWidgetAppGroup: "group.com.example.app.dev",
        TCScheduleWidgetURLScheme: "timecalendar-dev",
      })
      expect(
        plist.parse(
          readFileSync(join(dir, `${plugin.TARGET_NAME}.entitlements`), "utf8"),
        ),
      ).toEqual({ [GROUPS]: ["group.com.example.app.dev"] })
      expect(readFileSync(join(dir, "ScheduleWidget.swift"), "utf8")).toContain(
        "@main",
      )
      // 1C8F.1: defaults shared inside one App Group, which is all it reads.
      expect(
        plist.parse(readFileSync(join(dir, "PrivacyInfo.xcprivacy"), "utf8")),
      ).toEqual({
        NSPrivacyTracking: false,
        NSPrivacyTrackingDomains: [],
        NSPrivacyCollectedDataTypes: [],
        NSPrivacyAccessedAPITypes: [
          {
            NSPrivacyAccessedAPIType:
              "NSPrivacyAccessedAPICategoryUserDefaults",
            NSPrivacyAccessedAPITypeReasons: ["1C8F.1"],
          },
        ],
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("points the Android widget's deep links at the variant scheme", () => {
    const strings: Strings = {
      resources: {
        string: [
          { $: { name: "app_name" }, _: "TimeCalendar" },
          { $: { name: "schedule_widget_url_scheme" }, _: "stale" },
        ],
      },
    }
    expect(
      plugin.setSchemeString(strings, "timecalendar-dev").resources.string,
    ).toEqual([
      { $: { name: "app_name" }, _: "TimeCalendar" },
      {
        $: { name: "schedule_widget_url_scheme", translatable: "false" },
        _: "timecalendar-dev",
      },
    ])
  })

  it("ships the Glance receiver, provider info and dependencies in the module library", () => {
    const manifest = readFileSync(
      join(__dirname, "android/src/main/AndroidManifest.xml"),
      "utf8",
    )
    expect(manifest).toContain(
      'android:name="expo.modules.schedulewidget.ScheduleWidgetReceiver"',
    )
    expect(manifest).toContain("android.appwidget.action.APPWIDGET_UPDATE")
    expect(manifest).toContain('android:resource="@xml/schedule_widget_info"')
    const gradle = readFileSync(join(__dirname, "android/build.gradle"), "utf8")
    expect(gradle).toContain("androidx.glance:glance-appwidget:")
    expect(gradle).toContain("androidx.glance:glance-material3:")
    expect(gradle).toContain("org.jetbrains.kotlin.plugin.compose")
  })

  it("keeps the WorkManager constructor Glance needs in minified builds", () => {
    const android = join(__dirname, "android")
    expect(readFileSync(join(android, "build.gradle"), "utf8")).toMatch(
      /^\s*consumerProguardFiles 'consumer-rules\.pro'$/m,
    )
    expect(
      readFileSync(join(android, "consumer-rules.pro"), "utf8").split("\n"),
    ).toContain("-keep class * extends androidx.work.InputMerger { <init>(); }")
  })
})
