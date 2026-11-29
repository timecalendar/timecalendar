import type { ConfigContext, ExpoConfig } from "expo/config"

import { PERF_APPLICATION_ID, withPerfBuild } from "./perf/with-perf-build"

type BackendEnvironmentCapability = "development" | "preview" | "production"
type ReleaseOtaChannel = "preview" | "production"

const XPREM_UPDATE_URL = "https://ota.timecalendar.app/manifest"

// Per-channel xprem app targets. Both lanes currently point at the original
// TimeCalendar xprem app until ota.timecalendar.app is split into separate
// TimeCalendar Preview and TimeCalendar Production apps with dedicated
// ./codesigning/certs/preview.pem and ./codesigning/certs/production.pem certs.
const XPREM_CHANNEL_APPS: Record<
  ReleaseOtaChannel,
  { appId: string; codeSigningCertificate: string }
> = {
  preview: {
    appId: "e89170b9-5b32-44f0-8f78-33eadb60ec28",
    codeSigningCertificate: "./codesigning/certs/certificate.pem",
  },
  production: {
    appId: "e89170b9-5b32-44f0-8f78-33eadb60ec28",
    codeSigningCertificate: "./codesigning/certs/certificate.pem",
  },
}

const parseBackendEnvironmentCapability = (
  value: unknown,
): BackendEnvironmentCapability =>
  value === "development" || value === "preview" || value === "production"
    ? value
    : "production"

const getOtaChannel = (isDev: boolean): ReleaseOtaChannel | undefined => {
  if (isDev) return undefined

  const channel = process.env.OTA_CHANNEL
  if (channel === "preview" || channel === "production") {
    return channel
  }

  throw new Error(
    `OTA_CHANNEL must be one of preview, production for release builds; received ${channel ?? "an unset value"}`,
  )
}

export default ({ config }: ConfigContext): ExpoConfig => {
  // `perf` is the development identity's runtime in a profileable release APK
  // with its own id, so it installs beside `.dev` (mobile/perf/README.md).
  const isPerf = process.env.APP_VARIANT === "perf"
  const isDev = process.env.APP_VARIANT === "development" || isPerf
  const otaChannel = getOtaChannel(isDev)
  const backendEnvironmentCapability = parseBackendEnvironmentCapability(
    process.env.BACKEND_ENVIRONMENT_CAPABILITY,
  )
  const appId = isPerf
    ? PERF_APPLICATION_ID
    : isDev
      ? "fr.samuelprak.timecalendar.dev"
      : "fr.samuelprak.timecalendar"

  // One Firebase project per environment (Google best practice — Analytics,
  // Crashlytics, quotas and billing are all project-scoped). The dev variant
  // (.dev appId) is registered in the `timecalendar-dev` project; production
  // reuses the Flutter app's `timecalendar-samuelprak` config files. The four
  // files live (committed) in mobile/firebase/ — see mobile/firebase/README.md.
  const googleServicesAndroid = isDev
    ? "./firebase/google-services.dev.json"
    : "./firebase/google-services.json"
  const googleServicesIOS = isDev
    ? "./firebase/GoogleService-Info.dev.plist"
    : "./firebase/GoogleService-Info.plist"

  const expoConfig: ExpoConfig = {
    ...config,
    name: isPerf
      ? "TimeCalendar (Perf)"
      : isDev
        ? "TimeCalendar (Dev)"
        : "TimeCalendar",
    slug: "timecalendar",
    version: "4.0.0",
    platforms: ["ios", "android"],
    orientation: "default",
    icon: "./assets/images/icon.png",
    scheme: isPerf
      ? "timecalendar-perf"
      : isDev
        ? "timecalendar-dev"
        : "timecalendar",
    userInterfaceStyle: "automatic",
    // fingerprint policy: an OTA JS update is only delivered to a build whose
    // native runtime is compatible; any native-affecting change (new plugin, a
    // dep with native code, an SDK bump) forces a fresh native build instead of a
    // silently-incompatible OTA. See the Architecture Book "EAS / distribution".
    runtimeVersion: { policy: "fingerprint" },
    ios: {
      // iOS uses the top-level `icon` (the brand 1024² master, opaque, no alpha).
      // No per-platform `icon` override and no Icon Composer `.icon` bundle: the
      // app ships the flat TimeCalendar brand mark, not a liquid-glass treatment.
      supportsTablet: true,
      // Keep iPad windows resizable. The top-level `default` orientation lets
      // Expo generate portrait and both landscape orientations for every lane.
      requireFullScreen: false,
      bundleIdentifier: appId,
      googleServicesFile: googleServicesIOS,
      // Export-compliance: the app uses only standard/exempt encryption (HTTPS/TLS
      // to the API, unencrypted MMKV, platform-standard Firebase crypto — no
      // proprietary algorithm). Sets ITSAppUsesNonExemptEncryption=false so store
      // submissions are pre-cleared without interactive prompts.
      config: { usesNonExemptEncryption: false },
      // APNs push entitlement (ADR 026). The RNFB messaging plugin does NOT inject
      // aps-environment (it only wires the Android notification icon). Set it per
      // build identity so Fastlane app-store exports match the distribution
      // provisioning profile directly without EAS credential rewriting.
      entitlements: { "aps-environment": isDev ? "development" : "production" },
      infoPlist: {
        // FCM background receive (ADR 026): remote-notification wakes the app for
        // background data messages so the top-level background handler can run.
        UIBackgroundModes: ["remote-notification"],
        // React Native's development runtime requires HTTP and ws:// for remote
        // Metro servers, and iOS does not classify Tailscale addresses as local.
        // The production identity carries no ATS exception (D6).
        ...(isDev
          ? { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } }
          : {}),
      },
    },
    android: {
      package: appId,
      googleServicesFile: googleServicesAndroid,
      // Android 13+ runtime notification permission (ADR 026), paired with the
      // runtime request in @/firebase requestNotificationPermission.
      permissions: ["POST_NOTIFICATIONS"],
      // Legacy migration reads only the app sandbox; FileSystem's external-storage
      // permissions are unnecessary even on older supported Android versions.
      blockedPermissions: ["READ_EXTERNAL_STORAGE", "WRITE_EXTERNAL_STORAGE"],
      adaptiveIcon: {
        // Brand-pale-pink field (the icon card's own background tone) behind the
        // transparent calendar foreground. A flat colour, not a background image:
        // the shipped Flutter long-shadow layer is dropped for a cleaner adaptive
        // mask that themes correctly under M3.
        backgroundColor: "#FDE4E9",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      predictiveBackGestureEnabled: false,
    },
    plugins: [
      "expo-router",
      "expo-localization",
      "expo-updates",
      "./modules/legacy-migration-source/app.plugin.js",
      "./plugins/with-android-release-signing.js",
      // Local SQLite (Drizzle migration runner lives in src/db). expo-sqlite and
      // react-native-mmkv v4/Nitro both link under the existing iOS
      // useFrameworks "static" set below — no new expo-build-properties (D8).
      // MMKV v4 autolinks with no plugin entry.
      "expo-sqlite",
      // Camera + barcode scanning (the QR scanner, src/features/calendar-sources).
      // The native module autolinks under CNG; this plugin entry exists only to
      // inject the iOS NSCameraUsageDescription (a missing camera usage string is
      // an App Store rejection / iOS runtime crash) and to gate the barcode
      // scanner into the build. `recordAudioAndroid: false` keeps RECORD_AUDIO off
      // the Android manifest — QR scanning never records audio; no
      // microphonePermission for the same reason. Links under the existing iOS
      // useFrameworks "static" set below (no new expo-build-properties); the escape
      // if a pod breaks is ios.forceStaticLinking. The permission strings are
      // config-shape, prebuild-verified (R-1) — tsc/lint/Jest don't read them; a
      // real `expo prebuild` / e2e is the proof (see runtime.md + ADR 017). The
      // usage description is build-time config, OS-localized — NOT an i18n catalog
      // string.
      [
        "expo-camera",
        {
          cameraPermission:
            "TimeCalendar needs camera access to scan a QR code that adds your calendar.",
          recordAudioAndroid: false,
        },
      ],
      "@react-native-firebase/app",
      "@react-native-firebase/crashlytics",
      "@react-native-firebase/analytics",
      // FCM push receive (Phase 06 Ship A, ADR 026). The native module autolinks
      // under the existing iOS useFrameworks "static" set below (no new
      // expo-build-properties); the escape if a pod breaks is ios.forceStaticLinking.
      // The plugin adds the iOS aps-environment entitlement at prebuild; the
      // UIBackgroundModes remote-notification (so background data messages wake the
      // app) and the Android POST_NOTIFICATIONS permission are declared below. These
      // are config-shape, prebuild-verified (R-1) — tsc/lint/Jest don't read them; a
      // real `expo prebuild` / device build is the proof. The entitlement/background
      // mode are OS-localized build-time config, NOT i18n catalog strings.
      "@react-native-firebase/messaging",
      [
        "expo-build-properties",
        {
          // K-2 floors were iOS 15.1 / minSdk 24; SDK 56's own iOS minimum is
          // 16.4, so that is the effective floor (K-2 revisit recorded in
          // migration-approach.md §8 and the Architecture Book).
          // useFrameworks "static" is mandatory for @react-native-firebase — the
          // Firebase iOS SDK ships static frameworks. If a pod breaks under it,
          // the documented escape is ios.forceStaticLinking for the RNFB pods.
          ios: { deploymentTarget: "16.4", useFrameworks: "static" },
          // Dev variant only: release builds block cleartext HTTP by default,
          // which would silently break the http://10.0.2.2:3005 e2e call (D6).
          android: {
            minSdkVersion: 24,
            ...(isDev ? { usesCleartextTraffic: true } : {}),
          },
        },
      ],
      [
        "expo-splash-screen",
        {
          // Native static launch screen, drawn before any JS runs. This single
          // brand-pink literal (the Flutter `Colors.pink` identity tone #E91E63) is
          // the one color the splash can't source from the @/theme tokens: a native
          // launch screen runs pre-JS, so it can neither read JS theme tokens nor
          // switch on the OS color scheme. It is the brand fill (not a body-text
          // surface) and reads acceptably in both light and dark; the JS splash
          // overlay (src/features/splash/ui/splash-screen.tsx) mounts immediately after JS
          // loads and corrects to the scheme-appropriate @/theme token (design D5).
          backgroundColor: "#E91E63",
          android: {
            image: "./assets/images/splash-icon.png",
            imageWidth: 76,
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
    extra: {
      // The runtime variant, read at runtime via
      // `Constants.expoConfig?.extra?.appVariant` (src/config/variant.ts). It gates
      // the dev-only import deep link (src/app/dev-import.tsx / ADR 030): the route
      // file ships in the prod bundle (Expo Router bundles every src/app/*.tsx), so
      // an explicit named field — not __DEV__ (false in the release-config dev-
      // variant e2e build) nor scheme-sniffing — is the security boundary that keeps
      // the import inert in production. Pure JS config; no fingerprint bump.
      appVariant: isDev ? "development" : "production",
      backendEnvironmentCapability,
    },
    updates:
      isDev || otaChannel === undefined
        ? { enabled: false }
        : {
            enabled: true,
            url: XPREM_UPDATE_URL,
            fallbackToCacheTimeout: 0,
            codeSigningCertificate:
              XPREM_CHANNEL_APPS[otaChannel].codeSigningCertificate,
            codeSigningMetadata: {
              keyid: "main",
              alg: "rsa-v1_5-sha256",
            },
            requestHeaders: {
              "expo-channel-name": otaChannel,
              "expo-app-id": XPREM_CHANNEL_APPS[otaChannel].appId,
              // Empty means xprem's channel mapping decides the branch.
              "xprem-branch": "",
            },
          },
  }

  return isPerf ? withPerfBuild(expoConfig) : expoConfig
}
