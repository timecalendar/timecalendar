import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const plist = require("@expo/plist").default
const xcode = require("xcode")
const { addWatchTargets } = require("../watch/app.plugin.js")
const {
  addWidgetExtensionTarget,
  findWidgetTarget,
  TARGET_NAME: WIDGET_NAME,
} = require("../modules/schedule-widget/app.plugin.js")

const SDK_PROJECT = fileURLToPath(
  new URL("../plugins/__fixtures__/sdk58/project.pbxproj", import.meta.url),
)
const APPLICATION_PRODUCT_TYPE = "com.apple.product-type.application"
const IPAD_ORIENTATIONS_KEY = "UISupportedInterfaceOrientations~ipad"
const GENERIC_ORIENTATIONS_KEY = "UISupportedInterfaceOrientations"
const REQUIRED_ORIENTATIONS = new Set([
  "UIInterfaceOrientationPortrait",
  "UIInterfaceOrientationLandscapeLeft",
  "UIInterfaceOrientationLandscapeRight",
])

const REQUIRED_LOCALIZATIONS = ["fr", "en"]
const REQUIRED_API_REASONS = {
  NSPrivacyAccessedAPICategoryUserDefaults: ["CA92.1", "1C8F.1"],
  NSPrivacyAccessedAPICategoryFileTimestamp: ["C617.1"],
  NSPrivacyAccessedAPICategorySystemBootTime: ["35F9.1"],
  NSPrivacyAccessedAPICategoryDiskSpace: ["E174.1"],
}

// The widget only reads the App Group that the app writes.
const WIDGET_API_REASONS = {
  NSPrivacyAccessedAPICategoryUserDefaults: ["1C8F.1"],
}
const PRIVACY_MANIFEST = "PrivacyInfo.xcprivacy"
const WIDGET_MANIFEST_PATH = path.join(WIDGET_NAME, PRIVACY_MANIFEST)

const unquote = (value) => String(value).replace(/^"|"$/g, "")

export const normalizeDeviceFamily = (value) =>
  unquote(value).replace(/\s/g, "")

const targetBuildConfigurations = (project, target) => {
  const configurationList =
    project.pbxXCConfigurationList()[target.buildConfigurationList]
  assert.ok(
    configurationList,
    "Application target configuration list is missing",
  )

  const configurations = project.pbxXCBuildConfigurationSection()
  return configurationList.buildConfigurations.map(({ value }) => {
    const configuration = configurations[value]
    assert.ok(
      configuration,
      `Application build configuration ${value} is missing`,
    )
    return configuration
  })
}

/** The iPhone app. The Apple Watch app has the same product type and another SDK. */
export const findApplicationTarget = (project) => {
  const targets = Object.values(project.pbxNativeTargetSection()).filter(
    (target) =>
      unquote(target.productType) === APPLICATION_PRODUCT_TYPE &&
      targetBuildConfigurations(project, target).every(
        ({ buildSettings }) => unquote(buildSettings.SDKROOT) !== "watchos",
      ),
  )
  assert.equal(
    targets.length,
    1,
    `Expected one iPhone application target, found ${targets.length}`,
  )
  return targets[0]
}

export const verifyTargetConfigurations = (configurations) => {
  assert.ok(
    configurations.length > 0,
    "Application target has no build configurations",
  )

  for (const configuration of configurations) {
    const family = normalizeDeviceFamily(
      configuration.buildSettings.TARGETED_DEVICE_FAMILY,
    )
    assert.equal(
      family,
      "1,2",
      `${configuration.name} TARGETED_DEVICE_FAMILY must resolve exactly to 1,2`,
    )
    assert.equal(
      unquote(configuration.buildSettings.IPHONEOS_DEPLOYMENT_TARGET),
      "16.4",
      `${configuration.name} IPHONEOS_DEPLOYMENT_TARGET must remain 16.4`,
    )
  }

  const plistPaths = new Set(
    configurations.map((configuration) =>
      unquote(configuration.buildSettings.INFOPLIST_FILE),
    ),
  )
  assert.equal(
    plistPaths.size,
    1,
    "Application configurations must share one Info.plist",
  )
  const [plistPath] = plistPaths
  assert.ok(plistPath, "Application target INFOPLIST_FILE is missing")

  return { family: "1,2", plistPath }
}

export const verifyInfoPlist = (infoPlist) => {
  assert.notEqual(
    infoPlist.UIRequiresFullScreen,
    true,
    "UIRequiresFullScreen must not disable iPad resizing",
  )

  const orientationsByKey = {}
  for (const orientationKey of [
    GENERIC_ORIENTATIONS_KEY,
    IPAD_ORIENTATIONS_KEY,
  ]) {
    const orientations = infoPlist[orientationKey]
    assert.ok(
      Array.isArray(orientations) && orientations.length > 0,
      `${orientationKey} must contain orientations`,
    )
    for (const orientation of REQUIRED_ORIENTATIONS) {
      assert.ok(
        orientations.includes(orientation),
        `${orientationKey} must contain ${orientation}; received ${orientations.join(",")}`,
      )
    }
    orientationsByKey[orientationKey] = orientations
  }

  const localizations = infoPlist.CFBundleLocalizations
  assert.ok(
    Array.isArray(localizations) &&
      REQUIRED_LOCALIZATIONS.every((locale) => localizations.includes(locale)),
    `CFBundleLocalizations must contain ${REQUIRED_LOCALIZATIONS.join(",")}`,
  )
  assert.equal(
    infoPlist.UIViewControllerBasedStatusBarAppearance,
    true,
    "UIViewControllerBasedStatusBarAppearance must be true (iOS 27 SDK)",
  )

  return { orientationsByKey, localizations }
}

export const verifyPrivacyManifest = (privacyManifest) => {
  assert.equal(
    privacyManifest.NSPrivacyTracking,
    false,
    "PrivacyInfo.xcprivacy must declare NSPrivacyTracking=false",
  )
  assert.deepEqual(
    privacyManifest.NSPrivacyTrackingDomains ?? [],
    [],
    "PrivacyInfo.xcprivacy must declare no tracking domains",
  )
  const accessed = new Map(
    (privacyManifest.NSPrivacyAccessedAPITypes ?? []).map((entry) => [
      entry.NSPrivacyAccessedAPIType,
      entry.NSPrivacyAccessedAPITypeReasons ?? [],
    ]),
  )
  for (const [category, reasons] of Object.entries(REQUIRED_API_REASONS)) {
    for (const reason of reasons) {
      assert.ok(
        accessed.get(category)?.includes(reason),
        `PrivacyInfo.xcprivacy must declare ${category} reason ${reason}`,
      )
    }
  }
  const collected = privacyManifest.NSPrivacyCollectedDataTypes ?? []
  assert.ok(
    collected.length > 0,
    "PrivacyInfo.xcprivacy must declare collected data types",
  )
  for (const entry of collected) {
    assert.equal(
      entry.NSPrivacyCollectedDataTypeTracking,
      false,
      `${entry.NSPrivacyCollectedDataType} must not be used for tracking`,
    )
  }
  return { accessedApiCategories: [...accessed.keys()] }
}

/** The manifest of the widget says what its own binary uses, and no more. */
export const verifyWidgetPrivacyManifest = (privacyManifest) => {
  assert.equal(privacyManifest.NSPrivacyTracking, false)
  assert.deepEqual(
    Object.fromEntries(
      (privacyManifest.NSPrivacyAccessedAPITypes ?? []).map((entry) => [
        entry.NSPrivacyAccessedAPIType,
        entry.NSPrivacyAccessedAPITypeReasons,
      ]),
    ),
    WIDGET_API_REASONS,
    `${WIDGET_NAME} must declare the App Group reason, and only it`,
  )
}

/** Where a file is, from the folder of the project: each group can add a folder. */
const resolveInGroups = (objects, id) => {
  const item = objects.PBXFileReference[id] ?? objects.PBXGroup[id]
  const parent = Object.keys(objects.PBXGroup).find((key) =>
    objects.PBXGroup[key].children?.some(({ value }) => value === id),
  )
  return path.join(
    parent ? resolveInGroups(objects, parent) : "",
    item?.path ? unquote(item.path) : "",
  )
}

/**
 * A manifest that is in the folder but not in Resources never reaches the store.
 * `expected` is its path from the folder of the project: every target calls it the same.
 */
export const verifyPrivacyManifestIsBuilt = (project, target, expected) => {
  const objects = project.hash.project.objects
  const { value } = target.buildPhases.find(
    ({ comment }) => comment === "Resources",
  )
  const paths = objects.PBXResourcesBuildPhase[value].files.map((file) => {
    const { fileRef } = objects.PBXBuildFile[file.value]
    return resolveInGroups(objects, fileRef)
  })
  assert.deepEqual(
    paths.filter((file) => path.basename(file) === PRIVACY_MANIFEST),
    [expected],
    `${unquote(target.name)} must build ${expected} once`,
  )
}

const findProjectFile = (iosRoot) => {
  const projects = fs
    .readdirSync(iosRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.endsWith(".xcodeproj"))
  assert.equal(
    projects.length,
    1,
    "Expected exactly one generated Xcode project",
  )
  return path.join(iosRoot, projects[0].name, "project.pbxproj")
}

const resolvePlistPath = (iosRoot, plistPath) => {
  const relativePath = plistPath.replace(/^\$\(SRCROOT\)\/?/, "")
  return path.resolve(iosRoot, relativePath)
}

export const verifyAppDelegateFirebase = (appDelegateSource) => {
  assert.ok(
    appDelegateSource.includes("FirebaseApp.configure()"),
    "Generated AppDelegate.swift must inject FirebaseApp.configure()",
  )
}

export const verifyGeneratedProject = (iosRoot) => {
  const project = xcode.project(findProjectFile(iosRoot))
  project.parseSync()

  const applicationTarget = findApplicationTarget(project)
  const configurations = targetBuildConfigurations(project, applicationTarget)
  const { family, plistPath } = verifyTargetConfigurations(configurations)
  const resolvedPlistPath = resolvePlistPath(iosRoot, plistPath)
  assert.ok(
    fs.existsSync(resolvedPlistPath),
    `Application Info.plist does not exist at ${resolvedPlistPath}`,
  )

  const infoPlist = plist.parse(fs.readFileSync(resolvedPlistPath, "utf8"))
  const { orientationsByKey, localizations } = verifyInfoPlist(infoPlist)

  const appRoot = path.dirname(resolvedPlistPath)
  const privacyManifestPath = path.join(appRoot, "PrivacyInfo.xcprivacy")
  assert.ok(
    fs.existsSync(privacyManifestPath),
    `PrivacyInfo.xcprivacy does not exist at ${privacyManifestPath}`,
  )
  const { accessedApiCategories } = verifyPrivacyManifest(
    plist.parse(fs.readFileSync(privacyManifestPath, "utf8")),
  )
  const widgetTarget = findWidgetTarget(project)
  assert.ok(widgetTarget, `Target ${WIDGET_NAME} is missing`)
  verifyWidgetPrivacyManifest(
    plist.parse(
      fs.readFileSync(path.join(iosRoot, WIDGET_MANIFEST_PATH), "utf8"),
    ),
  )
  verifyPrivacyManifestIsBuilt(
    project,
    applicationTarget,
    path.relative(iosRoot, privacyManifestPath),
  )
  verifyPrivacyManifestIsBuilt(project, widgetTarget, WIDGET_MANIFEST_PATH)
  for (const locale of REQUIRED_LOCALIZATIONS) {
    const stringsPath = path.join(
      appRoot,
      "Supporting",
      `${locale}.lproj`,
      "InfoPlist.strings",
    )
    assert.ok(
      fs.existsSync(stringsPath) &&
        fs
          .readFileSync(stringsPath, "utf8")
          .includes("NSCameraUsageDescription"),
      `${stringsPath} must localize NSCameraUsageDescription`,
    )
  }

  const appDelegatePath = path.join(
    path.dirname(resolvedPlistPath),
    "AppDelegate.swift",
  )
  assert.ok(
    fs.existsSync(appDelegatePath),
    `Application AppDelegate.swift does not exist at ${appDelegatePath}`,
  )
  verifyAppDelegateFirebase(fs.readFileSync(appDelegatePath, "utf8"))

  console.log(`Application target: ${unquote(applicationTarget.name)}`)
  console.log(`TARGETED_DEVICE_FAMILY=${family}`)
  console.log(`UIRequiresFullScreen=${infoPlist.UIRequiresFullScreen}`)
  console.log("FirebaseApp.configure()=present")
  console.log(`CFBundleLocalizations=${localizations.join(",")}`)
  console.log("UIViewControllerBasedStatusBarAppearance=true")
  console.log(
    `PrivacyInfo.xcprivacy NSPrivacyTracking=false APIs=${accessedApiCategories.join(",")}`,
  )
  for (const [orientationKey, orientations] of Object.entries(
    orientationsByKey,
  )) {
    console.log(`${orientationKey}=${orientations.join(",")}`)
  }
}

const runSelfTest = () => {
  const baseConfiguration = {
    name: "Release",
    buildSettings: {
      INFOPLIST_FILE: '"TimeCalendar/Info.plist"',
      IPHONEOS_DEPLOYMENT_TARGET: "16.4",
      TARGETED_DEVICE_FAMILY: '"1,2"',
    },
  }
  assert.deepEqual(verifyTargetConfigurations([baseConfiguration]), {
    family: "1,2",
    plistPath: "TimeCalendar/Info.plist",
  })
  assert.throws(
    () =>
      verifyTargetConfigurations([
        {
          ...baseConfiguration,
          buildSettings: {
            ...baseConfiguration.buildSettings,
            TARGETED_DEVICE_FAMILY: '"1"',
          },
        },
      ]),
    /must resolve exactly to 1,2/,
  )

  const localizedPlist = {
    CFBundleLocalizations: ["fr", "en"],
    UIViewControllerBasedStatusBarAppearance: true,
  }
  assert.deepEqual(
    verifyInfoPlist({
      ...localizedPlist,
      UIRequiresFullScreen: false,
      [GENERIC_ORIENTATIONS_KEY]: [
        "UIInterfaceOrientationPortrait",
        "UIInterfaceOrientationLandscapeLeft",
        "UIInterfaceOrientationLandscapeRight",
      ],
      [IPAD_ORIENTATIONS_KEY]: [
        "UIInterfaceOrientationPortrait",
        "UIInterfaceOrientationLandscapeLeft",
        "UIInterfaceOrientationLandscapeRight",
      ],
    }),
    {
      orientationsByKey: {
        [GENERIC_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight",
        ],
        [IPAD_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight",
        ],
      },
      localizations: ["fr", "en"],
    },
  )
  assert.throws(
    () =>
      verifyInfoPlist({
        ...localizedPlist,
        UIRequiresFullScreen: false,
        [GENERIC_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
        ],
        [IPAD_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight",
        ],
      }),
    /UISupportedInterfaceOrientations must contain UIInterfaceOrientationLandscapeRight/,
  )
  assert.throws(
    () =>
      verifyInfoPlist({
        ...localizedPlist,
        UIRequiresFullScreen: false,
        [GENERIC_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight",
        ],
        [IPAD_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
        ],
      }),
    /must contain UIInterfaceOrientationLandscapeRight/,
  )
  assert.throws(
    () =>
      verifyInfoPlist({
        ...localizedPlist,
        UIRequiresFullScreen: true,
        [GENERIC_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight",
        ],
        [IPAD_ORIENTATIONS_KEY]: [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight",
        ],
      }),
    /must not disable iPad resizing/,
  )

  const allOrientations = [
    "UIInterfaceOrientationPortrait",
    "UIInterfaceOrientationLandscapeLeft",
    "UIInterfaceOrientationLandscapeRight",
  ]
  const orientedPlist = {
    ...localizedPlist,
    [GENERIC_ORIENTATIONS_KEY]: allOrientations,
    [IPAD_ORIENTATIONS_KEY]: allOrientations,
  }
  assert.throws(
    () => verifyInfoPlist({ ...orientedPlist, CFBundleLocalizations: ["en"] }),
    /CFBundleLocalizations must contain fr,en/,
  )
  assert.throws(
    () =>
      verifyInfoPlist({
        ...orientedPlist,
        UIViewControllerBasedStatusBarAppearance: false,
      }),
    /UIViewControllerBasedStatusBarAppearance must be true/,
  )

  const validPrivacyManifest = {
    NSPrivacyTracking: false,
    NSPrivacyTrackingDomains: [],
    NSPrivacyAccessedAPITypes: Object.entries(REQUIRED_API_REASONS).map(
      ([category, reasons]) => ({
        NSPrivacyAccessedAPIType: category,
        NSPrivacyAccessedAPITypeReasons: reasons,
      }),
    ),
    NSPrivacyCollectedDataTypes: [
      {
        NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeCrashData",
        NSPrivacyCollectedDataTypeTracking: false,
      },
    ],
  }
  verifyPrivacyManifest(validPrivacyManifest)
  assert.throws(
    () =>
      verifyPrivacyManifest({
        ...validPrivacyManifest,
        NSPrivacyTracking: true,
      }),
    /NSPrivacyTracking=false/,
  )
  assert.throws(
    () =>
      verifyPrivacyManifest({
        ...validPrivacyManifest,
        NSPrivacyAccessedAPITypes:
          validPrivacyManifest.NSPrivacyAccessedAPITypes.slice(1),
      }),
    /NSPrivacyAccessedAPICategoryUserDefaults reason CA92\.1/,
  )
  assert.throws(
    () =>
      verifyPrivacyManifest({
        ...validPrivacyManifest,
        NSPrivacyCollectedDataTypes: [
          {
            NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeDeviceID",
            NSPrivacyCollectedDataTypeTracking: true,
          },
        ],
      }),
    /must not be used for tracking/,
  )

  const widgetPrivacyManifest = {
    NSPrivacyTracking: false,
    NSPrivacyAccessedAPITypes: [
      {
        NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
        NSPrivacyAccessedAPITypeReasons: ["1C8F.1"],
      },
    ],
  }
  verifyWidgetPrivacyManifest(widgetPrivacyManifest)
  assert.throws(
    () =>
      verifyWidgetPrivacyManifest({
        ...widgetPrivacyManifest,
        NSPrivacyAccessedAPITypes: [],
      }),
    /must declare the App Group reason/,
  )

  // The watch app is an application too, whatever the order of the targets.
  const project = xcode.project(SDK_PROJECT)
  project.parseSync()
  const phone = findApplicationTarget(project)
  addWidgetExtensionTarget(project, {
    bundleIdentifier: "com.example.app",
    swiftFiles: [],
  })
  const widget = findWidgetTarget(project)
  verifyPrivacyManifestIsBuilt(project, widget, WIDGET_MANIFEST_PATH)
  assert.throws(
    () =>
      verifyPrivacyManifestIsBuilt(
        project,
        widget,
        path.join("TimeCalendar", PRIVACY_MANIFEST),
      ),
    /must build TimeCalendar\/PrivacyInfo\.xcprivacy once/,
  )
  addWatchTargets(project, {
    bundleIdentifier: "com.example.app",
    files: { TimeCalendarWatch: [], TimeCalendarWatchWidget: [] },
  })
  project.getFirstProject().firstProject.targets.reverse()
  assert.equal(
    unquote(project.getTarget(APPLICATION_PRODUCT_TYPE).target.name),
    "TimeCalendarWatch",
  )
  assert.equal(findApplicationTarget(project), phone)
  verifyPrivacyManifestIsBuilt(project, widget, WIDGET_MANIFEST_PATH)
  project.hash.project.objects.PBXResourcesBuildPhase[
    widget.buildPhases.find(({ comment }) => comment === "Resources").value
  ].files = []
  assert.throws(
    () => verifyPrivacyManifestIsBuilt(project, widget, WIDGET_MANIFEST_PATH),
    /must build TimeCalendarWidget\/PrivacyInfo\.xcprivacy once/,
  )

  verifyAppDelegateFirebase("FirebaseApp.configure()")
  assert.throws(
    () => verifyAppDelegateFirebase("class AppDelegate: ExpoAppDelegate {}"),
    /must inject FirebaseApp\.configure\(\)/,
  )

  console.log("iOS device-contract parser self-test passed")
}

const isEntryPoint = process.argv[1] === fileURLToPath(import.meta.url)
if (isEntryPoint) {
  if (process.argv[2] === "--self-test") {
    runSelfTest()
  } else {
    assert.ok(
      process.argv[2],
      "Usage: assert-ios-device-contract.mjs <ios-root>",
    )
    verifyGeneratedProject(path.resolve(process.argv[2]))
  }
}
