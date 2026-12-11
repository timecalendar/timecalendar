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
    expect(plugin.appGroupFor("fr.samuelprak.timecalendar")).toBe(
      "group.fr.samuelprak.timecalendar",
    )
    expect(plugin.appGroupFor("fr.samuelprak.timecalendar.dev")).toBe(
      "group.fr.samuelprak.timecalendar.dev",
    )
  })

  it("adds the App Group to existing entitlements, once", () => {
    const once = plugin.addAppGroup(
      { "aps-environment": "production" },
      "group.fr.samuelprak.timecalendar",
    )
    expect(once).toEqual({
      "aps-environment": "production",
      [GROUPS]: ["group.fr.samuelprak.timecalendar"],
    })
    expect(
      plugin.addAppGroup(once, "group.fr.samuelprak.timecalendar"),
    ).toEqual(once)
  })

  it("registers the iOS and Android mods", () => {
    const config = plugin(
      baseConfig("fr.samuelprak.timecalendar.dev", "timecalendar-dev"),
    )
    expect(config.mods?.ios?.entitlements).toBeDefined()
    expect(config.mods?.ios?.infoPlist).toBeDefined()
    expect(config.mods?.ios?.xcodeproj).toBeDefined()
    expect(config.mods?.ios?.dangerous).toBeDefined()
    expect(config.mods?.android?.strings).toBeDefined()
  })

  it("can leave iOS untouched", () => {
    const config = plugin(
      baseConfig("fr.samuelprak.timecalendar", "timecalendar"),
      {
        ios: false,
      },
    )
    expect(config.mods?.ios).toBeUndefined()
    expect(config.mods?.android?.strings).toBeDefined()
  })

  it("adds the WidgetKit extension target embedded in the app", () => {
    const project = plugin.addWidgetExtensionTarget(loadFixture(), {
      bundleIdentifier: "fr.samuelprak.timecalendar",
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

    for (const configuration of targetConfigurations(project, target)) {
      expect(configuration.buildSettings).toMatchObject({
        PRODUCT_BUNDLE_IDENTIFIER:
          '"fr.samuelprak.timecalendar.TimeCalendarWidget"',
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
    expect(host.buildPhases!.map((phase) => phase.comment)).toContain(
      "Copy Files",
    )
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
      bundleIdentifier: "fr.samuelprak.timecalendar",
      swiftFiles: SWIFT_FILES,
    })
    const once = project.writeSync()
    plugin.addWidgetExtensionTarget(project, {
      bundleIdentifier: "fr.samuelprak.timecalendar",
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
        bundleIdentifier: "fr.samuelprak.timecalendar",
        swiftFiles: SWIFT_FILES,
      })
      expect(reparsed.writeSync()).toBe(once)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("writes the extension sources, Info.plist and entitlements", async () => {
    const root = mkdtempSync(join(tmpdir(), "schedule-widget-ios-"))
    try {
      await plugin.writeExtensionFiles(root, {
        displayName: "TimeCalendar (Dev)",
        appGroup: "group.fr.samuelprak.timecalendar.dev",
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
        TCScheduleWidgetAppGroup: "group.fr.samuelprak.timecalendar.dev",
        TCScheduleWidgetURLScheme: "timecalendar-dev",
      })
      expect(
        plist.parse(
          readFileSync(join(dir, `${plugin.TARGET_NAME}.entitlements`), "utf8"),
        ),
      ).toEqual({ [GROUPS]: ["group.fr.samuelprak.timecalendar.dev"] })
      expect(readFileSync(join(dir, "ScheduleWidget.swift"), "utf8")).toContain(
        "@main",
      )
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
})
