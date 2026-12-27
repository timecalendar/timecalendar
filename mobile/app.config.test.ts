import plist from "@expo/plist"
import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import { SYNC_FORMAT } from "@timecalendar/client-core/sync/format"
import type { ConfigContext, ExpoConfig } from "expo/config"
import { execFile } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { promisify } from "node:util"

import configure, {
  BLOCKED_ANDROID_PERMISSIONS,
  iosPrivacyManifests,
} from "./app.config"
import firebaseJson from "./firebase.json"
import releaseConfig from "./mobile-release.config.json"
import { addPerfClient } from "./perf/with-perf-build"
import journal from "./src/db/migrations/meta/_journal.json"

type ConfigEnvironment = {
  APP_VARIANT?: string | undefined
  BACKEND_ENVIRONMENT_CAPABILITY?: string | undefined
  OTA_CHANNEL?: string | undefined
  SCHEDULE_WIDGET_IOS?: string | undefined
  WATCH_APP?: string | undefined
}

const originalEnvironment = process.env

type ResolvedConfig = ExpoConfig & { mods?: Record<string, unknown> }

const resolveConfig = (environment: ConfigEnvironment): ResolvedConfig => {
  process.env = { ...originalEnvironment, ...environment }

  for (const key of [
    "APP_VARIANT",
    "BACKEND_ENVIRONMENT_CAPABILITY",
    "OTA_CHANNEL",
    "SCHEDULE_WIDGET_IOS",
    "WATCH_APP",
  ] as const) {
    if (environment[key] === undefined) delete process.env[key]
  }

  return configure({ config: {} } as ConfigContext)
}

/** Makes the config read something else in one file. */
const replaceFile = (
  name: string,
  content: () => string | Buffer<ArrayBuffer>,
) => {
  const read = fs.readFileSync
  jest.spyOn(fs, "readFileSync").mockImplementation((file, options) => {
    if (!String(file).endsWith(name)) return read(file, options)
    const replaced = content()
    return options ? replaced.toString() : replaced
  })
}

afterEach(() => {
  process.env = originalEnvironment
  jest.restoreAllMocks()
})

describe("Expo distribution configuration", () => {
  it("keeps development on its dev identity with automatic OTA disabled", () => {
    const config = resolveConfig({
      APP_VARIANT: "development",
      BACKEND_ENVIRONMENT_CAPABILITY: "development",
    })

    expect(config.ios).toMatchObject({
      bundleIdentifier: "fr.samuelprak.timecalendar.dev",
      googleServicesFile: "./firebase/GoogleService-Info.dev.plist",
      supportsTablet: true,
      requireFullScreen: false,
      entitlements: { "aps-environment": "development" },
      infoPlist: {
        NSAppTransportSecurity: { NSAllowsArbitraryLoads: true },
      },
    })
    expect(config.orientation).toBe("default")
    expect(config.android).toMatchObject({
      package: "fr.samuelprak.timecalendar.dev",
      googleServicesFile: "./firebase/google-services.dev.json",
    })
    expect(config.updates).toEqual({ enabled: false })
    expect(config.runtimeVersion).toEqual({ policy: "fingerprint" })
    expect(config.extra?.backendEnvironmentCapability).toBe("development")
    expect(config.extra?.eas).toBeUndefined()
  })

  it("gives the perf variant its own id on the development runtime", () => {
    const config = resolveConfig({
      APP_VARIANT: "perf",
      BACKEND_ENVIRONMENT_CAPABILITY: "development",
    })

    expect(config.android).toMatchObject({
      package: "fr.samuelprak.timecalendar.perf",
      googleServicesFile: "./firebase/google-services.dev.json",
    })
    expect(config.ios?.bundleIdentifier).toBe("fr.samuelprak.timecalendar.perf")
    expect(config.ios?.entitlements).toEqual({
      "aps-environment": "development",
    })
    expect(config.scheme).toBe("timecalendar-perf")
    expect(config.name).toBe("TimeCalendar (Perf)")
    expect(config.updates).toEqual({ enabled: false })
    expect(config.extra?.appVariant).toBe("development")
    expect(config.extra?.perfVariant).toBe(true)
    expect(config.mods?.android).toEqual(
      expect.objectContaining({
        appBuildGradle: expect.any(Function),
        dangerous: expect.any(Function),
        manifest: expect.any(Function),
      }),
    )
  })

  it("adds no perf mods outside the perf variant", () => {
    const config = resolveConfig({
      APP_VARIANT: "development",
      BACKEND_ENVIRONMENT_CAPABILITY: "development",
    })

    expect(config.mods).toBeUndefined()
  })

  it("registers the perf id beside the dev Firebase client", () => {
    const devClient = {
      client_info: {
        android_client_info: { package_name: "fr.samuelprak.timecalendar.dev" },
      },
    }

    const { client } = addPerfClient({ client: [devClient] })

    expect(
      client.map(
        (entry: typeof devClient) =>
          entry.client_info.android_client_info.package_name,
      ),
    ).toEqual([
      "fr.samuelprak.timecalendar.dev",
      "fr.samuelprak.timecalendar.perf",
    ])
    expect(devClient.client_info.android_client_info.package_name).toBe(
      "fr.samuelprak.timecalendar.dev",
    )
  })

  it.each([
    {
      channel: "preview" as const,
      appId: "e89170b9-5b32-44f0-8f78-33eadb60ec28",
      cert: "./codesigning/certs/preview.pem",
    },
    {
      channel: "production" as const,
      appId: "425e3a8d-f7a7-4b3d-9477-084d0cd106e1",
      cert: "./codesigning/certs/production.pem",
    },
  ])(
    "resolves the signed xprem contract and production APNs entitlement for $channel",
    ({ channel, appId, cert }) => {
      const config = resolveConfig({
        OTA_CHANNEL: channel,
        BACKEND_ENVIRONMENT_CAPABILITY: channel,
      })

      expect(config.ios).toMatchObject({
        bundleIdentifier: "fr.samuelprak.timecalendar",
        googleServicesFile: "./firebase/GoogleService-Info.plist",
        supportsTablet: true,
        requireFullScreen: false,
        entitlements: { "aps-environment": "production" },
      })
      expect(config.orientation).toBe("default")
      expect(config.ios?.infoPlist).not.toHaveProperty("NSAppTransportSecurity")
      expect(config.android).toMatchObject({
        package: "fr.samuelprak.timecalendar",
        googleServicesFile: "./firebase/google-services.json",
      })
      expect(config.plugins).toContain(
        "./plugins/with-android-release-signing.js",
      )
      expect(config.updates).toEqual({
        enabled: true,
        url: "https://ota.timecalendar.app/manifest",
        fallbackToCacheTimeout: 0,
        codeSigningCertificate: cert,
        codeSigningMetadata: {
          keyid: "main",
          alg: "rsa-v1_5-sha256",
        },
        requestHeaders: {
          "expo-channel-name": channel,
          "expo-app-id": appId,
          "xprem-branch": "",
        },
      })
      expect(fs.existsSync(path.join(__dirname, cert))).toBe(true)
      expect(config.runtimeVersion).toEqual({ policy: "fingerprint" })
      expect(config.extra?.eas).toBeUndefined()
      expect(JSON.stringify(config)).not.toContain("expo.dev")
      expect(config.extra?.backendEnvironmentCapability).toBe(channel)
      // The recorder of the background steps is for test builds only.
      expect(config.ios?.infoPlist?.RecordsBackgroundSteps).toBe(
        channel !== "production",
      )
    },
  )

  it.each([undefined, "beta"])(
    "rejects an invalid release OTA channel (%s)",
    (channel) => {
      expect(() => resolveConfig({ OTA_CHANNEL: channel })).toThrow(
        "OTA_CHANNEL must be one of preview, production for release builds",
      )
    },
  )

  it("drops eas.json and enforces lane-specific mobile-release.config.json guarantees", () => {
    expect(fs.existsSync(path.join(__dirname, "eas.json"))).toBe(false)
    expect(JSON.stringify(releaseConfig)).not.toContain("expo.dev")
    expect(releaseConfig).not.toHaveProperty("eas")
    expect(releaseConfig).not.toHaveProperty("expoProjectId")

    // Private match git URL must never be committed in this public repo.
    expect(releaseConfig.ios).not.toHaveProperty("matchGitUrl")

    expect(releaseConfig.android).toEqual({
      projectDir: "android",
      keystorePathEnv: "ANDROID_KEYSTORE_PATH",
      keystorePasswordEnv: "ANDROID_KEYSTORE_PASSWORD",
      keyAliasEnv: "ANDROID_KEY_ALIAS",
      keyPasswordEnv: "ANDROID_KEY_PASSWORD",
      serviceAccountJsonPathEnv: "GOOGLE_PLAY_JSON_KEY_PATH",
    })

    for (const channel of ["preview", "production"] as const) {
      expect(releaseConfig.channels[channel].env).toEqual({
        OTA_CHANNEL: channel,
        BACKEND_ENVIRONMENT_CAPABILITY: channel,
      })
      expect(releaseConfig.channels[channel].ios).toMatchObject({
        bundleIdentifier: "fr.samuelprak.timecalendar",
        scheme: "TimeCalendar",
        workspace: "ios/TimeCalendar.xcworkspace",
        xcodeproj: "ios/TimeCalendar.xcodeproj",
        matchType: "appstore",
        exportMethod: "app-store",
      })
      // watch/app.plugin.test.ts says when the parts of the watch app are here too.
      expect(
        releaseConfig.channels[channel].ios.extensions.filter(
          ({ target }) => !target.startsWith("TimeCalendarWatch"),
        ),
      ).toEqual([
        {
          target: "TimeCalendarWidget",
          bundleIdentifier: "fr.samuelprak.timecalendar.TimeCalendarWidget",
        },
      ])
      // Both preview and production upload to Play's internal track first so
      // a production-channel build is verified on real devices before Play
      // promotion (never promoting a preview-channel build).
      expect(releaseConfig.channels[channel].android).toEqual({
        applicationId: "fr.samuelprak.timecalendar",
        gradleTask: "bundleRelease",
        track: "internal",
      })
    }

    // Both preview and production upload via pilot without assigning explicit
    // TestFlight groups: internal group "The Team" uses automatic distribution
    // in App Store Connect, which rejects explicit group assignment.
    for (const channel of ["preview", "production"] as const) {
      expect(releaseConfig.channels[channel].ios).toMatchObject({
        uploader: "pilot",
      })
      expect(releaseConfig.channels[channel].ios).not.toHaveProperty(
        "testflightGroups",
      )
      expect(releaseConfig.channels[channel].ios).not.toHaveProperty(
        "waitForProcessing",
      )
    }
  })

  it.each([undefined, "", "beta", "PREVIEW"])(
    "fails closed for a missing or malformed backend capability (%s)",
    (backendCapability) => {
      const config = resolveConfig({
        OTA_CHANNEL: "production",
        BACKEND_ENVIRONMENT_CAPABILITY: backendCapability,
      })

      expect(config.extra?.backendEnvironmentCapability).toBe("production")
      expect(config.extra?.appVariant).toBe("production")
      expect(config.updates?.requestHeaders?.["expo-channel-name"]).toBe(
        "production",
      )
    },
  )

  it("keeps backend capability independent from identity, OTA, and Firebase", () => {
    const config = resolveConfig({
      APP_VARIANT: "development",
      BACKEND_ENVIRONMENT_CAPABILITY: "preview",
    })

    expect(config.extra).toEqual({
      appVariant: "development",
      backendEnvironmentCapability: "preview",
      perfVariant: false,
    })
    expect(config.ios?.bundleIdentifier).toBe("fr.samuelprak.timecalendar.dev")
    expect(config.ios?.googleServicesFile).toBe(
      "./firebase/GoogleService-Info.dev.plist",
    )
    expect(config.updates).toEqual({ enabled: false })
  })
})

describe("The shape of the stored data", () => {
  const migration = journal.entries.at(-1)!.tag

  it.each(["preview", "production"])("is in the %s app", (channel) => {
    const { extra } = resolveConfig({ OTA_CHANNEL: channel })
    expect(extra?.storedData).toEqual({
      syncFormat: SYNC_FORMAT,
      migration,
    })
  })

  it.each(["development", "perf"])("is not in the %s app", (variant) => {
    const { extra } = resolveConfig({ APP_VARIANT: variant })
    expect(extra).not.toHaveProperty("storedData")
  })

  it.each([
    ["has no migration", '{"entries":[]}'],
    ["has a migration without a name", '{"entries":[{"idx":0}]}'],
    ["is something else", "{}"],
    ["is empty", ""],
  ])("stops a release when the journal %s", (_, content) => {
    replaceFile("_journal.json", () => content)
    expect(() => resolveConfig({ OTA_CHANNEL: "production" })).toThrow()
  })

  it("stops a release when the journal cannot be read", () => {
    replaceFile("_journal.json", () => {
      throw new Error("ENOENT")
    })
    expect(() => resolveConfig({ OTA_CHANNEL: "production" })).toThrow("ENOENT")
  })
})

describe("Schedule widget configuration", () => {
  const widgetPlugin = (config: ResolvedConfig) =>
    config.plugins?.find(
      (plugin) =>
        Array.isArray(plugin) &&
        plugin[0] === "./modules/schedule-widget/app.plugin.js",
    ) as [string, { ios: boolean }] | undefined

  it("adds the iOS widget extension by default", () => {
    const config = resolveConfig({ APP_VARIANT: "development" })
    expect(widgetPlugin(config)?.[1]).toEqual({ ios: true })
  })

  it("leaves iOS untouched when a store lane sets SCHEDULE_WIDGET_IOS=0", () => {
    const config = resolveConfig({
      APP_VARIANT: "production",
      OTA_CHANNEL: "preview",
      SCHEDULE_WIDGET_IOS: "0",
    })
    expect(widgetPlugin(config)?.[1]).toEqual({ ios: false })
  })
})

describe("Apple Watch app configuration", () => {
  const PLUGIN = "./watch/app.plugin.js"
  const CHANNELS = "watch/channels.json"
  const DEVELOPMENT = { APP_VARIANT: "development" }

  it("adds only the plugin and the hash of the watch app to a build of the CI", () => {
    const off = resolveConfig(DEVELOPMENT)
    expect(JSON.stringify(off)).not.toMatch(/watch/i)

    const on = resolveConfig({ ...DEVELOPMENT, WATCH_APP: "1" })
    // `app.plugin.test.ts` proves a second prebuild with the plugins in this order.
    const names = on.plugins!.map((entry) => [entry].flat()[0])
    expect(names.indexOf(PLUGIN)).toBe(
      names.indexOf("./modules/schedule-widget/app.plugin.js") - 1,
    )
    const { watchApp, ...extra } = on.extra!
    expect(watchApp).toMatch(/^[0-9a-f]{40}$/)
    expect({
      ...on,
      extra,
      plugins: on.plugins?.filter((plugin) => plugin !== PLUGIN),
    }).toEqual(off)
  })

  it.each(["preview", "production"])(
    "follows watch/channels.json in the %s app, and not the other channel",
    (channel) => {
      const isOn = (on: string) => {
        replaceFile(CHANNELS, () =>
          JSON.stringify({ preview: false, production: false, [on]: true }),
        )
        const { plugins, extra } = resolveConfig({ OTA_CHANNEL: channel })
        jest.restoreAllMocks()
        expect(plugins?.includes(PLUGIN)).toBe("watchApp" in extra!)
        return plugins?.includes(PLUGIN)
      }
      expect(isOn(channel)).toBe(true)
      expect(isOn(channel === "preview" ? "production" : "preview")).toBe(false)
    },
  )

  it("hashes the bytes of a file, also when they are not text", () => {
    const hashWith = (byte: number) => {
      replaceFile("AppIcon.appiconset/Contents.json", () => Buffer.of(byte))
      const { extra } = resolveConfig({ ...DEVELOPMENT, WATCH_APP: "1" })
      jest.restoreAllMocks()
      return extra!.watchApp as string
    }
    expect(hashWith(0xff)).not.toBe(hashWith(0xfe))
  })

  it("stops a store build that asks for the watch app by hand", () => {
    expect(() =>
      resolveConfig({ OTA_CHANNEL: "preview", WATCH_APP: "1" }),
    ).toThrow("WATCH_APP is for a build without a channel")
  })

  it.each(["{}", '{"production":"false"}'])(
    "stops a store build when the switch says %s",
    (content) => {
      replaceFile(CHANNELS, () => content)
      expect(() => resolveConfig({ OTA_CHANNEL: "production" })).toThrow(
        "must say true or false for production",
      )
    },
  )
})

describe("Store compliance configuration", () => {
  const variants = [
    { APP_VARIANT: "development" },
    { APP_VARIANT: "perf" },
    { OTA_CHANNEL: "preview" },
    { OTA_CHANNEL: "production" },
  ] as const

  it.each(variants)(
    "declares a no-tracking iOS privacy manifest (%o)",
    (environment) => {
      const config = resolveConfig(environment)
      const manifest = config.ios?.privacyManifests

      expect(manifest).toEqual(iosPrivacyManifests(accountTextsArePublic()))
      expect(manifest?.NSPrivacyTracking).toBe(false)
      expect(manifest?.NSPrivacyTrackingDomains).toEqual([])

      const reasons = Object.fromEntries(
        (manifest?.NSPrivacyAccessedAPITypes ?? []).map((entry) => [
          entry.NSPrivacyAccessedAPIType,
          entry.NSPrivacyAccessedAPITypeReasons,
        ]),
      )
      expect(reasons).toEqual({
        NSPrivacyAccessedAPICategoryUserDefaults: ["CA92.1"],
        NSPrivacyAccessedAPICategoryFileTimestamp: [
          "C617.1",
          "0A2A.1",
          "3B52.1",
        ],
        NSPrivacyAccessedAPICategorySystemBootTime: ["35F9.1"],
        NSPrivacyAccessedAPICategoryDiskSpace: ["E174.1", "85F4.1"],
      })
    },
  )

  it("declares exactly the data TimeCalendar collects without an account, links all but crash data, untracked", () => {
    const collected = iosPrivacyManifests(false).NSPrivacyCollectedDataTypes

    expect(
      Object.fromEntries(
        collected.map((entry) => [
          entry.NSPrivacyCollectedDataType,
          entry.NSPrivacyCollectedDataTypePurposes,
        ]),
      ),
    ).toEqual({
      NSPrivacyCollectedDataTypeDeviceID: [
        "NSPrivacyCollectedDataTypePurposeAppFunctionality",
      ],
      NSPrivacyCollectedDataTypeCrashData: [
        "NSPrivacyCollectedDataTypePurposeAppFunctionality",
      ],
      NSPrivacyCollectedDataTypeEmailAddress: [
        "NSPrivacyCollectedDataTypePurposeAppFunctionality",
      ],
      NSPrivacyCollectedDataTypeCustomerSupport: [
        "NSPrivacyCollectedDataTypePurposeAppFunctionality",
      ],
      NSPrivacyCollectedDataTypeOtherUserContent: [
        "NSPrivacyCollectedDataTypePurposeAppFunctionality",
      ],
      NSPrivacyCollectedDataTypeOtherDiagnosticData: [
        "NSPrivacyCollectedDataTypePurposeAppFunctionality",
      ],
    })
    expect(
      collected
        .filter((entry) => entry.NSPrivacyCollectedDataTypeLinked)
        .map((entry) => entry.NSPrivacyCollectedDataType),
    ).toEqual([
      "NSPrivacyCollectedDataTypeDeviceID",
      "NSPrivacyCollectedDataTypeEmailAddress",
      "NSPrivacyCollectedDataTypeCustomerSupport",
      "NSPrivacyCollectedDataTypeOtherUserContent",
      "NSPrivacyCollectedDataTypeOtherDiagnosticData",
    ])
    expect(
      collected.filter((entry) => entry.NSPrivacyCollectedDataTypeTracking),
    ).toEqual([])
  })

  it("adds what the optional account holds, links all but crash data, still untracked", () => {
    const collected = iosPrivacyManifests(true).NSPrivacyCollectedDataTypes

    expect(
      collected
        .filter((entry) => entry.NSPrivacyCollectedDataTypeLinked)
        .map((entry) => entry.NSPrivacyCollectedDataType),
    ).toEqual([
      "NSPrivacyCollectedDataTypeDeviceID",
      "NSPrivacyCollectedDataTypeEmailAddress",
      "NSPrivacyCollectedDataTypeUserID",
      "NSPrivacyCollectedDataTypeOtherUserContent",
      "NSPrivacyCollectedDataTypeCustomerSupport",
      "NSPrivacyCollectedDataTypeOtherDiagnosticData",
    ])
    expect(
      collected.filter((entry) => entry.NSPrivacyCollectedDataTypeTracking),
    ).toEqual([])
  })

  it("disables Firebase Messaging auto-init until permission is granted and strips AD_ID", () => {
    expect(firebaseJson["react-native"]).toMatchObject({
      messaging_auto_init_enabled: false,
      messaging_ios_auto_register_for_remote_messages: false,
      messaging_android_notification_channel_id: "schedule_changes",
    })
    expect(BLOCKED_ANDROID_PERMISSIONS).toContain(
      "com.google.android.gms.permission.AD_ID",
    )
  })

  it.each(variants)(
    "localizes iOS in French and English (%o)",
    (environment) => {
      const config = resolveConfig(environment)

      expect(config.locales).toEqual({
        fr: "./locales/ios-fr.json",
        en: "./locales/ios-en.json",
      })
      expect(config.ios?.infoPlist).toMatchObject({
        CFBundleDevelopmentRegion: "fr",
        CFBundleLocalizations: ["fr", "en"],
        UIViewControllerBasedStatusBarAppearance: true,
      })

      for (const [locale, file] of Object.entries(config.locales ?? {})) {
        const strings = JSON.parse(
          fs.readFileSync(path.join(__dirname, String(file)), "utf8"),
        )
        // Nested under `ios` so Expo doesn't copy plist keys into strings.xml.
        expect(Object.keys(strings)).toEqual(["ios"])
        expect(strings.ios.NSCameraUsageDescription).toEqual(expect.any(String))
        if (locale === "fr") {
          expect(strings.ios.NSCameraUsageDescription).toBe(
            "TimeCalendar a besoin d’accéder à l’appareil photo pour scanner un QR code et ajouter votre emploi du temps.",
          )
        }
      }
    },
  )

  it.each(variants)(
    "blocks unused Android permissions but keeps CAMERA and POST_NOTIFICATIONS (%o)",
    (environment) => {
      const config = resolveConfig(environment)
      const blocked = config.android?.blockedPermissions ?? []

      expect(blocked).toEqual(BLOCKED_ANDROID_PERMISSIONS)
      expect(config.android?.permissions).toEqual(["POST_NOTIFICATIONS"])
      for (const required of ["CAMERA", "POST_NOTIFICATIONS"]) {
        expect(
          blocked.some((permission) => permission.endsWith(required)),
        ).toBe(false)
      }
      for (const permission of [
        "RECORD_AUDIO",
        "READ_PHONE_STATE",
        "READ_EXTERNAL_STORAGE",
        "WRITE_EXTERNAL_STORAGE",
        "MANAGE_EXTERNAL_STORAGE",
        "READ_MEDIA_IMAGES",
        "READ_MEDIA_VIDEO",
        "READ_MEDIA_AUDIO",
        "READ_MEDIA_VISUAL_USER_SELECTED",
        "ACCESS_MEDIA_LOCATION",
        "SYSTEM_ALERT_WINDOW",
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
        "ACCESS_BACKGROUND_LOCATION",
        "READ_CONTACTS",
        "WRITE_CONTACTS",
        "SCHEDULE_EXACT_ALARM",
        "USE_EXACT_ALARM",
        "USE_FULL_SCREEN_INTENT",
        "FOREGROUND_SERVICE",
        "USE_BIOMETRIC",
        "USE_FINGERPRINT",
        "ACCESS_WIFI_STATE",
      ]) {
        expect(blocked).toContain(`android.permission.${permission}`)
      }
      expect(blocked).toContain(
        "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
      )
    },
  )

  it("shows the logo on a white or black launch screen on both platforms", () => {
    const config = resolveConfig({ OTA_CHANNEL: "production" })
    const splash = config.plugins?.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === "expo-splash-screen",
    )

    // The @/theme `background` tokens (src/theme/tokens.ts).
    expect(splash?.[1]).toEqual({
      backgroundColor: "#FFFFFF",
      image: "./assets/images/splash-icon.png",
      imageWidth: 100,
      dark: {
        backgroundColor: "#000000",
        image: "./assets/images/splash-icon-dark.png",
      },
    })
  })

  it.each(["development", "preview", "production"])(
    "links iOS pods as dynamic frameworks for the %s build (RNFB 27 SPM)",
    (channel) => {
      const config = resolveConfig(
        channel === "development"
          ? {
              APP_VARIANT: "development",
              BACKEND_ENVIRONMENT_CAPABILITY: "development",
            }
          : { OTA_CHANNEL: channel },
      )
      const buildProperties = config.plugins?.find(
        (plugin) =>
          Array.isArray(plugin) && plugin[0] === "expo-build-properties",
      )

      // @react-native-firebase 27 resolves Firebase through SPM and fails
      // `pod install` on static pod linkage ("SPM + static linkage is not
      // supported"), so "static" is a broken build, not a style choice.
      expect(buildProperties?.[1]).toMatchObject({
        ios: { deploymentTarget: "16.4", useFrameworks: "dynamic" },
      })
    },
  )

  it.each(variants)(
    "pins Android Auto Backup and wires the backup allowlist plugin (%o)",
    (environment) => {
      const config = resolveConfig(environment)

      expect(config.android?.allowBackup).toBe(true)
      expect(config.plugins).toContain("./plugins/with-android-backup.js")
      expect(config.plugins).not.toContain(
        "./modules/legacy-migration-source/app.plugin.js",
      )
    },
  )

  it.each(variants)(
    "turns off Android's sampled memory checker (%o)",
    (environment) => {
      expect(resolveConfig(environment).plugins).toContain(
        "./plugins/with-android-gwp-asan-off.js",
      )
    },
  )

  it("wires the Android notification plugin and its monochrome icon", () => {
    const config = resolveConfig({ OTA_CHANNEL: "production" })

    expect(config.plugins).toContain("./plugins/with-android-notifications.js")
    for (const density of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
      expect(
        fs.existsSync(
          path.join(
            __dirname,
            "assets/images/android-notification-icon",
            `${density}.png`,
          ),
        ),
      ).toBe(true)
    }
  })

  it("registers expo-notifications for local reminders only, after the notification plugin", () => {
    const config = resolveConfig({ OTA_CHANNEL: "production" })
    const plugins = config.plugins ?? []
    const local = plugins.findIndex(
      (plugin) => Array.isArray(plugin) && plugin[0] === "expo-notifications",
    )
    const ours = plugins.indexOf("./plugins/with-android-notifications.js")

    expect(plugins[local]).toEqual([
      "expo-notifications",
      { enableRemoteNotifications: false },
    ])
    // Later-registered mods run first: ours must run after expo's so the FCM
    // meta-data and the notification_icon drawables are the ones that stay.
    expect(local).toBeGreaterThan(ours)
    expect(config.ios?.entitlements?.["aps-environment"]).toBe("production")
  })

  it("keeps non-native paths out of the runtime fingerprint", () => {
    const ignored = fs
      .readFileSync(path.join(__dirname, ".fingerprintignore"), "utf8")
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))

    expect(ignored).toEqual([
      ".expo/",
      "android/",
      "ios/",
      "dist/",
      "**/*.test.ts",
      "**/*.test.tsx",
      "*.md",
      ".env*",
      "*.tsbuildinfo",
      "store/",
      "perf/",
      "../client-core/**",
    ])
  })

  it("keeps mobile-ota.yaml env vars aligned with mobile-release.config.json so OTA fingerprints match store binaries", () => {
    const workflow = fs.readFileSync(
      path.join(__dirname, "../.github/workflows/mobile-ota.yaml"),
      "utf8",
    )

    for (const channel of ["preview", "production"] as const) {
      const env = releaseConfig.channels[channel].env
      for (const [key, value] of Object.entries(env)) {
        if (key === "OTA_CHANNEL") continue
        expect(workflow).toContain(`${key}=${value}`)
      }
    }

    // preview-binary runs expo-updates fingerprint:generate directly and must
    // match the preview store lane env vars verbatim.
    for (const [key, value] of Object.entries(
      releaseConfig.channels.preview.env,
    )) {
      const pattern = new RegExp(`${key}:\\s*["']?${value}["']?`)
      expect(workflow).toMatch(pattern)
    }

    // Store lanes enable the iOS widget extension by default, so OTA workflows
    // must not override SCHEDULE_WIDGET_IOS.
    expect(workflow).not.toContain("SCHEDULE_WIDGET_IOS")
  })
})

type XmlNode = { $: Record<string, string> }

type GeneratedConfig = {
  ios: {
    infoPlist: {
      CFBundleURLTypes: { CFBundleURLSchemes: string[] }[]
    } & Record<string, unknown>
  }
  android: {
    manifest: {
      manifest: {
        "uses-permission": XmlNode[]
        application: (XmlNode & {
          activity: { "intent-filter": { data?: XmlNode[] }[] }[]
        })[]
      }
    }
    strings: { resources: { string: (XmlNode & { _: string })[] } }
  }
}

// What prebuild would write, with every plugin applied (Expo's own included),
// which the plain config object does not show.
const generateConfig = async (
  environment: ConfigEnvironment,
): Promise<GeneratedConfig> => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      require.resolve("expo/bin/cli"),
      "config",
      "--type",
      "introspect",
      "--json",
    ],
    {
      cwd: __dirname,
      env: { ...originalEnvironment, ...environment },
      maxBuffer: 32 * 1024 * 1024,
    },
  )
  return JSON.parse(stdout)._internal.modResults
}

describe.each([
  {
    variant: "production",
    environment: { APP_VARIANT: "production", OTA_CHANNEL: "production" },
    scheme: "timecalendar",
    identifier: "fr.samuelprak.timecalendar",
    // Expo adds the Google address of the production Firebase file. The file of
    // the two other variants has none.
    googleSchemes: [
      plist.parse(
        fs.readFileSync(
          path.join(__dirname, "firebase/GoogleService-Info.plist"),
          "utf8",
        ),
      ).REVERSED_CLIENT_ID,
    ],
  },
  {
    variant: "development",
    environment: { APP_VARIANT: "development" },
    scheme: "timecalendar-dev",
    identifier: "fr.samuelprak.timecalendar.dev",
    googleSchemes: [],
  },
  {
    variant: "perf",
    environment: { APP_VARIANT: "perf" },
    scheme: "timecalendar-perf",
    identifier: "fr.samuelprak.timecalendar.perf",
    googleSchemes: [],
  },
])(
  "Generated native configuration ($variant)",
  ({ environment, scheme, identifier, googleSchemes }) => {
    let generated: GeneratedConfig

    beforeAll(async () => {
      generated = await generateConfig(environment)
    }, 120_000)

    // `exp+timecalendar` comes from expo-dev-client.
    it("answers to its scheme, then its identifier, on both systems", () => {
      const iosSchemes = generated.ios.infoPlist.CFBundleURLTypes.flatMap(
        (type) => type.CFBundleURLSchemes,
      )
      const androidSchemes =
        generated.android.manifest.manifest.application[0]!.activity.flatMap(
          (activity) => activity["intent-filter"],
        )
          .flatMap((filter) => filter.data ?? [])
          .map((data) => data.$["android:scheme"])

      expect(iosSchemes).toEqual([
        scheme,
        identifier,
        ...googleSchemes,
        "exp+timecalendar",
      ])
      expect(androidSchemes).toEqual([scheme, identifier, "exp+timecalendar"])
    })

    it("keeps the widgets on the first address", () => {
      const widgetScheme = generated.android.strings.resources.string.find(
        (item) => item.$.name === "schedule_widget_url_scheme",
      )

      expect(widgetScheme?._).toBe(scheme)
    })

    it("keeps our own Android backup rules beside secure storage", () => {
      // Our rules win today even without this option, so the manifest alone would
      // not show that it is gone.
      expect(resolveConfig(environment).plugins).toContainEqual([
        "expo-secure-store",
        expect.objectContaining({ configureAndroidBackup: false }),
      ])
      expect(
        generated.android.manifest.manifest.application[0]!.$,
      ).toMatchObject({
        "android:allowBackup": "true",
        "android:fullBackupContent": "@xml/timecalendar_backup_rules",
        "android:dataExtractionRules":
          "@xml/timecalendar_data_extraction_rules",
      })
    })

    it("writes the memory checker off into the Android manifest", () => {
      expect(
        generated.android.manifest.manifest.application[0]!.$[
          "android:gwpAsanMode"
        ],
      ).toBe("never")
    })

    it("asks for no biometrics", () => {
      const permissions = generated.android.manifest.manifest["uses-permission"]
      const names = (nodes: XmlNode[]) =>
        nodes.map((permission) => permission.$["android:name"])
      const isRemoved = (permission: XmlNode) =>
        permission.$["tools:node"] === "remove"
      const requested = names(permissions.filter((node) => !isRemoved(node)))

      // Secure storage brings both, and Gradle merges them after this step: only
      // these marks keep them out of the app.
      expect(names(permissions.filter(isRemoved))).toEqual(
        expect.arrayContaining([
          "android.permission.USE_BIOMETRIC",
          "android.permission.USE_FINGERPRINT",
        ]),
      )
      expect(requested).toEqual([
        "android.permission.INTERNET",
        "android.permission.VIBRATE",
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.CAMERA",
      ])
      expect(generated.ios.infoPlist).not.toHaveProperty(
        "NSFaceIDUsageDescription",
      )
    })
  },
)
