import fs from "node:fs"
import path from "node:path"

import type { ConfigContext, ExpoConfig } from "expo/config"

import configure from "./app.config"
import releaseConfig from "./mobile-release.config.json"
import { addPerfClient } from "./perf/with-perf-build"

type ConfigEnvironment = {
  APP_VARIANT?: string | undefined
  BACKEND_ENVIRONMENT_CAPABILITY?: string | undefined
  OTA_CHANNEL?: string | undefined
}

const originalEnvironment = process.env

type ResolvedConfig = ExpoConfig & { mods?: Record<string, unknown> }

const resolveConfig = (environment: ConfigEnvironment): ResolvedConfig => {
  process.env = { ...originalEnvironment, ...environment }

  for (const key of [
    "APP_VARIANT",
    "BACKEND_ENVIRONMENT_CAPABILITY",
    "OTA_CHANNEL",
  ] as const) {
    if (environment[key] === undefined) delete process.env[key]
  }

  return configure({ config: {} } as ConfigContext)
}

afterEach(() => {
  process.env = originalEnvironment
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

  it.each(["preview", "production"] as const)(
    "resolves the signed xprem contract and production APNs entitlement for %s",
    (channel) => {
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
        codeSigningCertificate: "./codesigning/certs/certificate.pem",
        codeSigningMetadata: {
          keyid: "main",
          alg: "rsa-v1_5-sha256",
        },
        requestHeaders: {
          "expo-channel-name": channel,
          "expo-app-id": "e89170b9-5b32-44f0-8f78-33eadb60ec28",
          "xprem-branch": "",
        },
      })
      expect(config.runtimeVersion).toEqual({ policy: "fingerprint" })
      expect(config.extra?.eas).toBeUndefined()
      expect(JSON.stringify(config)).not.toContain("expo.dev")
      expect(config.extra?.backendEnvironmentCapability).toBe(channel)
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
      // Both preview and production upload to Play's internal track first so
      // a production-channel build is verified on real devices before Play
      // promotion (never promoting a preview-channel build).
      expect(releaseConfig.channels[channel].android).toEqual({
        applicationId: "fr.samuelprak.timecalendar",
        gradleTask: "bundleRelease",
        track: "internal",
      })
    }

    expect(releaseConfig.channels.preview.ios).toMatchObject({
      uploader: "pilot",
      testflightGroups: ["The Team"],
    })
    expect(releaseConfig.channels.production.ios).toMatchObject({
      uploader: "altool",
    })
    expect(releaseConfig.channels.production.ios).not.toHaveProperty(
      "testflightGroups",
    )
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
    })
    expect(config.ios?.bundleIdentifier).toBe("fr.samuelprak.timecalendar.dev")
    expect(config.ios?.googleServicesFile).toBe(
      "./firebase/GoogleService-Info.dev.plist",
    )
    expect(config.updates).toEqual({ enabled: false })
  })
})
