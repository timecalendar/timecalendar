const fs = require("node:fs/promises")
const path = require("node:path")

const plist = require("@expo/plist").default
const {
  withDangerousMod,
  withInfoPlist,
  withXcodeProject,
} = require("expo/config-plugins")

const {
  addAppGroup,
  appGroupFor,
  extensionInfoPlist,
} = require("../modules/schedule-widget/app.plugin.js")

// The Apple Watch app and its widget, two targets of the generated iPhone
// project. The iPhone app contains the watch app, in `Watch/`, and the watch
// app contains the widget, in `PlugIns/`. No pod is linked to them.
//
// The `xcode` package only knows the watch apps of before watchOS 7, and puts
// every extension in the first target, so each link is written here.
//
// app.config.ts lists this plugin only when the watch app is on (README.md).

const WATCH_APP = {
  name: "TimeCalendarWatch",
  folder: "app",
  bundleSuffix: "watchkitapp",
  productType: "com.apple.product-type.application",
  product: "TimeCalendarWatch.app",
  fileType: "wrapper.application",
  settings: { ASSETCATALOG_COMPILER_APPICON_NAME: "AppIcon" },
  runpath: '"$(inherited) @executable_path/Frameworks"',
}
const WATCH_WIDGET = {
  name: "TimeCalendarWatchWidget",
  folder: "widget",
  bundleSuffix: "watchkitapp.widget",
  productType: "com.apple.product-type.app-extension",
  product: "TimeCalendarWatchWidget.appex",
  fileType: '"wrapper.app-extension"',
  settings: {},
  runpath:
    '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
}
const DEPLOYMENT_TARGET = "10.0"
// The library of core/Package.swift, for both targets.
const CORE = { relativePath: "../watch/core", product: "WatchCore" }
const ICON_SET = "Assets.xcassets/AppIcon.appiconset"

// What a file of a target is, and the phase that builds it.
const FILE_TYPES = {
  ".swift": { type: "sourcecode.swift", phase: "Sources" },
  ".xcassets": { type: "folder.assetcatalog", phase: "Resources" },
  ".xcprivacy": { type: "text.xml", phase: "Resources" },
}

// How the ids of our objects begin in the project file. `prebuild --no-clean` keeps
// the project, and Expo changes every target in it, so ours are made again each time.
const ID_PREFIX = "7C5A7C40"

// Values of CopyFilesBuildPhase.dstSubfolderSpec.
const PRODUCTS_DIRECTORY = 16
const PLUGINS_DIRECTORY = 13

const quote = (value) => `"${value}"`
const unquote = (value) => String(value).replace(/^"(.*)"$/, "$1")
const bundleIdOf = (part, bundleIdentifier) =>
  `${bundleIdentifier}.${part.bundleSuffix}`

/** The files of one folder that Xcode builds, folders inside it included. */
async function listFiles(folder, prefix = "") {
  const entries = await fs.readdir(path.join(folder, prefix), {
    withFileTypes: true,
  })
  const files = await Promise.all(
    entries
      .filter(({ name }) => !name.startsWith("."))
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((entry) => {
        const file = path.posix.join(prefix, entry.name)
        if (FILE_TYPES[path.extname(entry.name)]) return file
        if (entry.isDirectory()) return listFiles(folder, file)
        throw new Error(`withWatchApp: add the type of ${file} to FILE_TYPES`)
      }),
  )
  return files.flat()
}

function infoPlists({
  displayName,
  bundleIdentifier,
  version,
  buildNumber,
  recordsSteps = false,
}) {
  const widget = {
    ...extensionInfoPlist({
      displayName,
      appGroup: appGroupFor(bundleIdentifier),
      version,
      buildNumber,
    }),
    ITSAppUsesNonExemptEncryption: false,
    // The recorder of the trial (core/Sources/WatchCore/StepLog.swift).
    RecordsBackgroundSteps: recordsSteps,
  }
  const { NSExtension: _, ...app } = widget
  return {
    [WATCH_WIDGET.name]: widget,
    [WATCH_APP.name]: {
      ...app,
      UISupportedInterfaceOrientations: [
        "UIInterfaceOrientationPortrait",
        "UIInterfaceOrientationPortraitUpsideDown",
      ],
      WKApplication: true,
      WKCompanionAppBundleIdentifier: bundleIdentifier,
    },
  }
}

/** Copies the sources of both targets into ios/, and writes what depends on the app. */
async function writeWatchFiles(platformProjectRoot, { icon, ...options }) {
  const plists = infoPlists(options)
  for (const part of [WATCH_APP, WATCH_WIDGET]) {
    const destination = path.join(platformProjectRoot, part.name)
    await fs.rm(destination, { recursive: true, force: true })
    await fs.cp(path.join(__dirname, part.folder), destination, {
      recursive: true,
    })
    await fs.writeFile(
      path.join(destination, "Info.plist"),
      plist.build(plists[part.name]),
    )
    await fs.writeFile(
      path.join(destination, `${part.name}.entitlements`),
      plist.build(addAppGroup({}, appGroupFor(options.bundleIdentifier))),
    )
  }
  // The icon of the iPhone app: its card fits in the circle that watchOS cuts.
  await fs.copyFile(
    icon,
    path.join(platformProjectRoot, WATCH_APP.name, ICON_SET, "icon.png"),
  )
}

/** The same rule as `parseBackendEnvironmentCapability`: anything unknown is production. */
const isTestBuild = ({ extra }) =>
  ["development", "preview"].includes(extra?.backendEnvironmentCapability)

const isOurs = (id) => String(id).startsWith(ID_PREFIX)

/** Removes every object of an earlier run, and what the others say of it. */
function removeWatchTargets(project) {
  const removeKeys = (section) => {
    for (const key of Object.keys(section)) if (isOurs(key)) delete section[key]
  }
  for (const section of Object.values(project.hash.project.objects)) {
    removeKeys(section)
    for (const object of Object.values(section))
      for (const [field, value] of Object.entries(object))
        if (Array.isArray(value))
          object[field] = value.filter((entry) => !isOurs(entry?.value))
  }
  const { attributes } = project.getFirstProject().firstProject
  removeKeys(attributes?.TargetAttributes ?? {})
}

/** Adds one object to the project file, and gives the reference to it. */
function addObject(project, isa, comment, fields) {
  const { objects } = project.hash.project
  const ours = Object.values(objects).flatMap((section) =>
    Object.keys(section).filter(isOurs),
  )
  const value = ID_PREFIX + String(ours.length).padStart(16, "0")
  objects[isa] = objects[isa] ?? {}
  objects[isa][value] = { isa, ...fields }
  objects[isa][`${value}_comment`] = comment
  return { value, comment }
}

function addPhase(project, isa, name, files, fields = {}) {
  return addObject(project, isa, name, {
    buildActionMask: 2147483647,
    files,
    runOnlyForDeploymentPostprocessing: 0,
    ...fields,
  })
}

const findTarget = (project, name) =>
  Object.values(project.pbxNativeTargetSection()).find(
    (target) => typeof target === "object" && unquote(target.name) === name,
  )

function addConfigurations(project, part, { bundleIdentifier, host }) {
  // The signing and the versions are the ones of the iPhone app.
  const inherited = {}
  for (const key of [
    "CODE_SIGN_STYLE",
    "CURRENT_PROJECT_VERSION",
    "DEVELOPMENT_TEAM",
    "MARKETING_VERSION",
  ]) {
    const value = project.getBuildProperty(key, "Release", host)
    if (value !== undefined) inherited[key] = value
  }
  const configurations = ["Debug", "Release"].map((name) =>
    addObject(project, "XCBuildConfiguration", name, {
      buildSettings: {
        ...inherited,
        ...part.settings,
        CLANG_ENABLE_MODULES: "YES",
        CODE_SIGN_ENTITLEMENTS: `${part.name}/${part.name}.entitlements`,
        GENERATE_INFOPLIST_FILE: "NO",
        INFOPLIST_FILE: `${part.name}/Info.plist`,
        LD_RUNPATH_SEARCH_PATHS: part.runpath,
        PRODUCT_BUNDLE_IDENTIFIER: quote(bundleIdOf(part, bundleIdentifier)),
        PRODUCT_NAME: '"$(TARGET_NAME)"',
        SDKROOT: "watchos",
        SKIP_INSTALL: "YES",
        SWIFT_OPTIMIZATION_LEVEL: name === "Debug" ? '"-Onone"' : '"-O"',
        SWIFT_VERSION: "5.0",
        TARGETED_DEVICE_FAMILY: 4,
        WATCHOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
      },
      name,
    }),
  )
  return addObject(
    project,
    "XCConfigurationList",
    `Build configuration list for PBXNativeTarget "${part.name}"`,
    {
      buildConfigurations: configurations,
      defaultConfigurationIsVisible: 0,
      defaultConfigurationName: "Release",
    },
  )
}

/** Adds one target with its files, its phases and its settings. */
function addTarget(project, part, { files, ...options }) {
  const phases = { Sources: [], Resources: [] }
  const children = [...files, "Info.plist", `${part.name}.entitlements`].map(
    (file) => {
      const name = path.posix.basename(file)
      const { type = "text.plist.xml", phase } =
        FILE_TYPES[path.extname(name)] ?? {}
      const reference = addObject(project, "PBXFileReference", name, {
        lastKnownFileType: type,
        name: quote(name),
        // From ios/: `xcode` gives a file of another target with the same path
        // the reference of this one, and each target has an Info.plist.
        path: quote(`${part.name}/${file}`),
        sourceTree: '"<group>"',
      })
      if (phase)
        phases[phase].push(
          addObject(project, "PBXBuildFile", `${name} in ${phase}`, {
            fileRef: reference.value,
            fileRef_comment: name,
          }),
        )
      return reference
    },
  )
  const group = addObject(project, "PBXGroup", part.name, {
    children,
    name: part.name,
    sourceTree: '"<group>"',
  })
  const { firstProject } = project.getFirstProject()
  project.getPBXGroupByKey(firstProject.mainGroup).children.push(group)

  const product = addObject(project, "PBXFileReference", part.product, {
    explicitFileType: part.fileType,
    includeInIndex: 0,
    path: part.product,
    sourceTree: "BUILT_PRODUCTS_DIR",
  })
  project.getPBXGroupByKey(firstProject.productRefGroup).children.push(product)

  const target = addObject(project, "PBXNativeTarget", part.name, {
    buildConfigurationList: addConfigurations(project, part, options).value,
    buildPhases: [
      addPhase(project, "PBXSourcesBuildPhase", "Sources", phases.Sources),
      addPhase(project, "PBXFrameworksBuildPhase", "Frameworks", []),
      addPhase(
        project,
        "PBXResourcesBuildPhase",
        "Resources",
        phases.Resources,
      ),
    ],
    buildRules: [],
    dependencies: [],
    name: part.name,
    productName: part.name,
    productReference: product.value,
    productReference_comment: part.product,
    productType: quote(part.productType),
  })
  firstProject.targets.push(target)
  project.addTargetAttribute("CreatedOnToolsVersion", "16.0", {
    uuid: target.value,
  })
  return { uuid: target.value, product }
}

/** Makes `host` build `target` first, then copy it into its own bundle. */
function embed(project, host, target, { name, phase, dstPath, folder }) {
  const proxy = addObject(
    project,
    "PBXContainerItemProxy",
    "PBXContainerItemProxy",
    {
      containerPortal: project.hash.project.rootObject,
      containerPortal_comment: "Project object",
      proxyType: 1,
      remoteGlobalIDString: target.uuid,
      remoteInfo: name,
    },
  )
  host.dependencies.push(
    addObject(project, "PBXTargetDependency", "PBXTargetDependency", {
      target: target.uuid,
      target_comment: name,
      targetProxy: proxy.value,
      targetProxy_comment: proxy.comment,
    }),
  )
  const file = addObject(
    project,
    "PBXBuildFile",
    `${target.product.comment} in ${phase}`,
    {
      fileRef: target.product.value,
      fileRef_comment: target.product.comment,
      settings: { ATTRIBUTES: ["RemoveHeadersOnCopy"] },
    },
  )
  // Right after Resources, where Xcode puts it. After the scripts of React
  // Native and CocoaPods, Xcode stops on "Cycle inside".
  const phases = host.buildPhases
  const resources = phases.findIndex(({ comment }) => comment === "Resources")
  phases.splice(
    resources === -1 ? phases.length : resources + 1,
    0,
    addPhase(project, "PBXCopyFilesBuildPhase", phase, [file], {
      dstPath,
      dstSubfolderSpec: folder,
      name: quote(phase),
    }),
  )
}

/** Links one library of a local Swift package to both targets. */
function linkPackage(project, { relativePath, product }) {
  const { firstProject } = project.getFirstProject()
  const reference = addObject(
    project,
    "XCLocalSwiftPackageReference",
    `XCLocalSwiftPackageReference "${relativePath}"`,
    { relativePath: quote(relativePath) },
  )
  firstProject.packageReferences = [
    ...(firstProject.packageReferences ?? []),
    reference,
  ]
  const { PBXFrameworksBuildPhase } = project.hash.project.objects
  for (const { name } of [WATCH_APP, WATCH_WIDGET]) {
    const target = findTarget(project, name)
    const dependency = addObject(
      project,
      "XCSwiftPackageProductDependency",
      product,
      { productName: product },
    )
    target.packageProductDependencies = [dependency]
    const frameworks = target.buildPhases.find(
      ({ comment }) => comment === "Frameworks",
    )
    PBXFrameworksBuildPhase[frameworks.value].files.push(
      addObject(project, "PBXBuildFile", `${product} in Frameworks`, {
        productRef: dependency.value,
        productRef_comment: product,
      }),
    )
  }
}

/** Adds the watch app and its widget, in the place of the ones of an earlier run. */
function addWatchTargets(project, { bundleIdentifier, files }) {
  removeWatchTargets(project)

  const host = project.getFirstTarget().firstTarget
  const options = { bundleIdentifier, host: host.name }
  const app = addTarget(project, WATCH_APP, {
    ...options,
    files: files[WATCH_APP.name],
  })
  const widget = addTarget(project, WATCH_WIDGET, {
    ...options,
    files: files[WATCH_WIDGET.name],
  })
  embed(project, findTarget(project, WATCH_APP.name), widget, {
    name: WATCH_WIDGET.name,
    phase: "Embed Foundation Extensions",
    dstPath: '""',
    folder: PLUGINS_DIRECTORY,
  })
  embed(project, host, app, {
    name: WATCH_APP.name,
    phase: "Embed Watch Content",
    dstPath: '"$(CONTENTS_FOLDER_PATH)/Watch"',
    folder: PRODUCTS_DIRECTORY,
  })
  linkPackage(project, CORE)
  return project
}

const listWatchFiles = async () => ({
  [WATCH_APP.name]: await listFiles(path.join(__dirname, WATCH_APP.folder)),
  [WATCH_WIDGET.name]: await listFiles(
    path.join(__dirname, WATCH_WIDGET.folder),
  ),
})

module.exports = function withWatchApp(config) {
  const bundleIdentifier = config.ios?.bundleIdentifier
  if (!bundleIdentifier)
    throw new Error("withWatchApp: ios.bundleIdentifier is required")
  if (!config.icon) throw new Error("withWatchApp: icon is required")

  config = withDangerousMod(config, [
    "ios",
    async (mod) => {
      const { platformProjectRoot, projectRoot } = mod.modRequest
      await writeWatchFiles(platformProjectRoot, {
        displayName: config.name,
        bundleIdentifier,
        version: config.version ?? "1.0.0",
        buildNumber: config.ios?.buildNumber ?? "1",
        icon: path.resolve(projectRoot, config.icon),
        recordsSteps: isTestBuild(config),
      })
      return mod
    },
  ])
  // Without this, the iPhone app never opens a session with the watch
  // (modules/watch-link/ios/WatchBuild.swift).
  config = withInfoPlist(config, (mod) => {
    mod.modResults.HasWatchApp = true
    return mod
  })
  return withXcodeProject(config, async (mod) => {
    addWatchTargets(mod.modResults, {
      bundleIdentifier,
      files: await listWatchFiles(),
    })
    return mod
  })
}

module.exports.PARTS = [WATCH_APP, WATCH_WIDGET].map(
  ({ name, bundleSuffix }) => ({ target: name, bundleSuffix }),
)
module.exports.addWatchTargets = addWatchTargets
module.exports.findTarget = findTarget
module.exports.listWatchFiles = listWatchFiles
module.exports.writeWatchFiles = writeWatchFiles
