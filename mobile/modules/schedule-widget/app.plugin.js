const fs = require("node:fs/promises")
const path = require("node:path")

const plist = require("@expo/plist").default
const {
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withStringsXml,
  withXcodeProject,
} = require("expo/config-plugins")

// Home and lock screen schedule widgets (src/features/widgets publishes the
// snapshot; this module renders it natively).
//
// iOS: a WidgetKit app extension target, added to the generated Xcode project,
// shares the snapshot with the app through an App Group derived from the bundle
// identifier — `group.com.example.app.dev` and
// `group.com.example.app` never collide. Both targets carry the group
// entitlement and an Info.plist key naming it, plus the URL scheme the widget
// links into.
//
// Android: the Glance widget, its receiver and its provider XML ship inside the
// module library (merged by Gradle); the plugin only points the widget's deep
// links at this variant's URL scheme.

const TARGET_NAME = "TimeCalendarWidget"
const BUNDLE_SUFFIX = "TimeCalendarWidget"
const SOURCE_DIR = path.join(__dirname, "widget-ios")
const APP_GROUP_KEY = "TCScheduleWidgetAppGroup"
const URL_SCHEME_KEY = "TCScheduleWidgetURLScheme"
const APP_GROUPS_ENTITLEMENT = "com.apple.security.application-groups"
const SCHEME_STRING = "schedule_widget_url_scheme"
const DEPLOYMENT_TARGET = "16.4"
const EMBED_PHASE_NAME = "Embed Foundation Extensions"
const PRIVACY_MANIFEST = "PrivacyInfo.xcprivacy"

const appGroupFor = (bundleIdentifier) => `group.${bundleIdentifier}`

const schemeOf = (config) =>
  Array.isArray(config.scheme) ? config.scheme[0] : config.scheme

function requireBundleIdentifier(config) {
  const bundleIdentifier = config.ios?.bundleIdentifier
  if (!bundleIdentifier)
    throw new Error("withScheduleWidget: ios.bundleIdentifier is required")
  return bundleIdentifier
}

function addAppGroup(entitlements, group) {
  const groups = Array.isArray(entitlements[APP_GROUPS_ENTITLEMENT])
    ? entitlements[APP_GROUPS_ENTITLEMENT]
    : []
  return {
    ...entitlements,
    [APP_GROUPS_ENTITLEMENT]: groups.includes(group)
      ? groups
      : [...groups, group],
  }
}

function extensionInfoPlist({
  displayName,
  appGroup,
  scheme,
  version,
  buildNumber,
}) {
  return {
    CFBundleDevelopmentRegion: "$(DEVELOPMENT_LANGUAGE)",
    CFBundleDisplayName: displayName,
    CFBundleExecutable: "$(EXECUTABLE_NAME)",
    CFBundleIdentifier: "$(PRODUCT_BUNDLE_IDENTIFIER)",
    CFBundleInfoDictionaryVersion: "6.0",
    CFBundleName: "$(PRODUCT_NAME)",
    CFBundlePackageType: "$(PRODUCT_BUNDLE_PACKAGE_TYPE)",
    // Literal like the app's own Info.plist (Expo writes `version` and
    // `ios.buildNumber` there): App Store validation requires an embedded
    // extension to match its host, and `agvtool` bumps both files together.
    CFBundleShortVersionString: version,
    CFBundleVersion: buildNumber,
    CFBundleLocalizations: ["fr", "en"],
    NSExtension: {
      NSExtensionPointIdentifier: "com.apple.widgetkit-extension",
    },
    [APP_GROUP_KEY]: appGroup,
    [URL_SCHEME_KEY]: scheme ?? "",
  }
}

async function widgetSwiftSources() {
  return (await fs.readdir(SOURCE_DIR)).filter((name) =>
    name.endsWith(".swift"),
  )
}

/** Copies the sources and writes the extension's plists into ios/. */
async function writeExtensionFiles(platformProjectRoot, options) {
  const destination = path.join(platformProjectRoot, TARGET_NAME)
  await fs.rm(destination, { recursive: true, force: true })
  await fs.mkdir(destination, { recursive: true })
  for (const name of [...(await widgetSwiftSources()), PRIVACY_MANIFEST]) {
    await fs.copyFile(path.join(SOURCE_DIR, name), path.join(destination, name))
  }
  await fs.writeFile(
    path.join(destination, "Info.plist"),
    plist.build(extensionInfoPlist(options)),
  )
  await fs.writeFile(
    path.join(destination, `${TARGET_NAME}.entitlements`),
    plist.build({ [APP_GROUPS_ENTITLEMENT]: [options.appGroup] }),
  )
}

function targetBuildConfigurations(project, target) {
  const lists = project.pbxXCConfigurationList()
  const configurations = project.pbxXCBuildConfigurationSection()
  const list = lists[target.buildConfigurationList]
  return (list?.buildConfigurations ?? []).map(
    ({ value }) => configurations[value],
  )
}

/** The extension target, whether xcode stored its name quoted or not. */
function findWidgetTarget(project) {
  return Object.values(project.pbxNativeTargetSection()).find(
    (target) =>
      typeof target === "object" &&
      String(target.name).replace(/^"(.*)"$/, "$1") === TARGET_NAME,
  )
}

/**
 * xcode appends the host's "Copy Files" embed phase after every script phase
 * (React Native bundling, CocoaPods). Xcode then reports "Cycle inside
 * <App>" once a script phase depends on the embedded product, so the phase is
 * named like Xcode's own and moved right after Resources, as Xcode places it.
 */
function embedBeforeScriptPhases(project, hostPhases, phasesBefore) {
  const index = hostPhases.findIndex((phase) => !phasesBefore.has(phase.value))
  if (index === -1) return
  const [embed] = hostPhases.splice(index, 1)
  embed.comment = EMBED_PHASE_NAME
  const copyPhases = project.hash.project.objects.PBXCopyFilesBuildPhase
  copyPhases[embed.value].name = `"${EMBED_PHASE_NAME}"`
  copyPhases[`${embed.value}_comment`] = EMBED_PHASE_NAME
  const resources = hostPhases.findIndex(
    (phase) => phase.comment === "Resources",
  )
  hostPhases.splice(
    resources === -1 ? hostPhases.length : resources + 1,
    0,
    embed,
  )
}

/**
 * Builds the privacy manifest into the extension, once, also in a project made
 * before it existed. Written here because `xcode` does not know this type of file.
 */
function addPrivacyManifest(project, target) {
  const {
    PBXBuildFile,
    PBXFileReference,
    PBXGroup,
    PBXResourcesBuildPhase: phases,
  } = project.hash.project.objects
  const comment = `${PRIVACY_MANIFEST} in Resources`
  const phase = target.buildPhases.find(
    (candidate) => candidate.comment === "Resources",
  )
  const group = Object.values(PBXGroup).find(
    (candidate) => candidate.path === TARGET_NAME,
  )
  if (!phase || !group)
    throw new Error(`${TARGET_NAME} has no Resources phase or no group`)
  const { files } = phases[phase.value]
  if (files.some((file) => file.comment === comment)) return

  const fileRef = project.generateUuid()
  PBXFileReference[fileRef] = {
    isa: "PBXFileReference",
    lastKnownFileType: "text.xml",
    path: PRIVACY_MANIFEST,
    sourceTree: '"<group>"',
  }
  PBXFileReference[`${fileRef}_comment`] = PRIVACY_MANIFEST
  group.children.push({ value: fileRef, comment: PRIVACY_MANIFEST })

  const value = project.generateUuid()
  PBXBuildFile[value] = {
    isa: "PBXBuildFile",
    fileRef,
    fileRef_comment: PRIVACY_MANIFEST,
  }
  PBXBuildFile[`${value}_comment`] = comment
  files.push({ value, comment })
}

/** Adds the WidgetKit extension target. An existing one only gets its privacy manifest. */
function addWidgetExtensionTarget(project, { bundleIdentifier, swiftFiles }) {
  const existing = findWidgetTarget(project)
  if (existing) {
    addPrivacyManifest(project, existing)
    return project
  }

  const objects = project.hash.project.objects
  // xcode only records target dependencies when both sections already exist.
  objects.PBXTargetDependency = objects.PBXTargetDependency ?? {}
  objects.PBXContainerItemProxy = objects.PBXContainerItemProxy ?? {}

  const mainTarget = project.getFirstTarget()
  const mainSettings =
    targetBuildConfigurations(project, mainTarget.firstTarget).find(
      (configuration) => configuration?.name === "Release",
    )?.buildSettings ?? {}

  const plists = ["Info.plist", `${TARGET_NAME}.entitlements`]
  const group = project.addPbxGroup(
    [...swiftFiles, ...plists],
    TARGET_NAME,
    TARGET_NAME,
  )
  // addPbxGroup also creates a PBXBuildFile per file; the plists belong to no
  // build phase (they are build settings), so drop theirs.
  const buildFiles = project.pbxBuildFileSection()
  for (const child of group.pbxGroup.children) {
    if (!plists.includes(child.comment)) continue
    for (const key of Object.keys(buildFiles)) {
      if (buildFiles[key]?.fileRef === child.value) {
        delete buildFiles[key]
        delete buildFiles[`${key}_comment`]
      }
    }
  }
  const mainGroup = project.getFirstProject().firstProject.mainGroup
  project.addToPbxGroup(group.uuid, mainGroup)

  const hostPhases = mainTarget.firstTarget.buildPhases
  const phasesBefore = new Set(hostPhases.map((phase) => phase.value))
  const target = project.addTarget(
    TARGET_NAME,
    "app_extension",
    TARGET_NAME,
    `${bundleIdentifier}.${BUNDLE_SUFFIX}`,
  )
  embedBeforeScriptPhases(project, hostPhases, phasesBefore)

  // xcode names the product after the target; an app extension is `.appex`.
  const productRef = target.pbxNativeTarget.productReference
  const fileReferences = project.pbxFileReferenceSection()
  if (fileReferences[productRef]) {
    fileReferences[productRef].path = `"${TARGET_NAME}.appex"`
    fileReferences[`${productRef}_comment`] = `${TARGET_NAME}.appex`
  }

  project.addBuildPhase(
    swiftFiles,
    "PBXSourcesBuildPhase",
    "Sources",
    target.uuid,
  )
  project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid)
  addPrivacyManifest(project, target.pbxNativeTarget)
  project.addBuildPhase(
    [],
    "PBXFrameworksBuildPhase",
    "Frameworks",
    target.uuid,
  )

  const inherited = (key, fallback) =>
    mainSettings[key] === undefined ? fallback : mainSettings[key]
  for (const configuration of targetBuildConfigurations(
    project,
    target.pbxNativeTarget,
  )) {
    const isDebug = configuration.name === "Debug"
    configuration.buildSettings = {
      ...configuration.buildSettings,
      CLANG_ENABLE_MODULES: "YES",
      CODE_SIGN_ENTITLEMENTS: `${TARGET_NAME}/${TARGET_NAME}.entitlements`,
      CODE_SIGN_STYLE: inherited("CODE_SIGN_STYLE", "Automatic"),
      CURRENT_PROJECT_VERSION: inherited("CURRENT_PROJECT_VERSION", "1"),
      ...(mainSettings.DEVELOPMENT_TEAM === undefined
        ? {}
        : { DEVELOPMENT_TEAM: mainSettings.DEVELOPMENT_TEAM }),
      GENERATE_INFOPLIST_FILE: "NO",
      INFOPLIST_FILE: `${TARGET_NAME}/Info.plist`,
      IPHONEOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
      LD_RUNPATH_SEARCH_PATHS:
        '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      MARKETING_VERSION: inherited("MARKETING_VERSION", "1.0"),
      PRODUCT_BUNDLE_IDENTIFIER: `"${bundleIdentifier}.${BUNDLE_SUFFIX}"`,
      PRODUCT_NAME: '"$(TARGET_NAME)"',
      SDKROOT: "iphoneos",
      SKIP_INSTALL: "YES",
      SWIFT_EMIT_LOC_STRINGS: "YES",
      SWIFT_OPTIMIZATION_LEVEL: isDebug ? '"-Onone"' : '"-O"',
      SWIFT_VERSION: "5.0",
      TARGETED_DEVICE_FAMILY: '"1,2"',
    }
    delete configuration.buildSettings.GCC_PREPROCESSOR_DEFINITIONS
  }

  project.addTargetAttribute("CreatedOnToolsVersion", "16.0", target)
  return project
}

function withScheduleWidgetIos(config) {
  const bundleIdentifier = requireBundleIdentifier(config)
  const appGroup = appGroupFor(bundleIdentifier)
  const scheme = schemeOf(config)

  config = withEntitlementsPlist(config, (mod) => {
    mod.modResults = addAppGroup(mod.modResults, appGroup)
    return mod
  })
  config = withInfoPlist(config, (mod) => {
    mod.modResults[APP_GROUP_KEY] = appGroup
    return mod
  })
  config = withDangerousMod(config, [
    "ios",
    async (mod) => {
      await writeExtensionFiles(mod.modRequest.platformProjectRoot, {
        displayName: mod.name ?? config.name,
        appGroup,
        scheme,
        version: config.version ?? "1.0.0",
        buildNumber: config.ios?.buildNumber ?? "1",
      })
      return mod
    },
  ])
  return withXcodeProject(config, async (mod) => {
    addWidgetExtensionTarget(mod.modResults, {
      bundleIdentifier,
      swiftFiles: await widgetSwiftSources(),
    })
    return mod
  })
}

function setSchemeString(strings, scheme) {
  const items = strings.resources.string ?? []
  const next = items.filter((item) => item.$?.name !== SCHEME_STRING)
  next.push({ $: { name: SCHEME_STRING, translatable: "false" }, _: scheme })
  return { ...strings, resources: { ...strings.resources, string: next } }
}

function withScheduleWidgetAndroid(config) {
  const scheme = schemeOf(config)
  if (!scheme) return config
  return withStringsXml(config, (mod) => {
    mod.modResults = setSchemeString(mod.modResults, scheme)
    return mod
  })
}

module.exports = function withScheduleWidget(config, { ios = true } = {}) {
  if (ios) config = withScheduleWidgetIos(config)
  return withScheduleWidgetAndroid(config)
}

module.exports.TARGET_NAME = TARGET_NAME
module.exports.appGroupFor = appGroupFor
module.exports.addAppGroup = addAppGroup
module.exports.extensionInfoPlist = extensionInfoPlist
module.exports.writeExtensionFiles = writeExtensionFiles
module.exports.addWidgetExtensionTarget = addWidgetExtensionTarget
module.exports.findWidgetTarget = findWidgetTarget
module.exports.setSchemeString = setSchemeString
