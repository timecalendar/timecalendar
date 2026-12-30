import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import { SYNC_FORMAT } from "@timecalendar/client-core/sync/format"
import type { ConfigContext, ExpoConfig } from "expo/config"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"

import { PERF_APPLICATION_ID, withPerfBuild } from "./perf/with-perf-build"

type BackendEnvironmentCapability = "development" | "preview" | "production"
type ReleaseOtaChannel = "preview" | "production"

const XPREM_UPDATE_URL = "https://ota.timecalendar.app/manifest"

// Per-channel xprem app targets on ota.timecalendar.app. Preview and production
// keep the same store bundle/package ID (fr.samuelprak.timecalendar) but use
// isolated xprem apps, signing keypairs, and API tokens so a preview publish can
// never target production devices.
const XPREM_CHANNEL_APPS: Record<
  ReleaseOtaChannel,
  { appId: string; codeSigningCertificate: string }
> = {
  preview: {
    appId: "e89170b9-5b32-44f0-8f78-33eadb60ec28",
    codeSigningCertificate: "./codesigning/certs/preview.pem",
  },
  production: {
    appId: "425e3a8d-f7a7-4b3d-9477-084d0cd106e1",
    codeSigningCertificate: "./codesigning/certs/production.pem",
  },
}

// Android permissions no TimeCalendar feature uses. Libraries (expo-camera,
// expo-file-system, Firebase, Play install referrer…) can merge these into the
// release manifest; blocking them keeps the Play Data safety form and the
// permission prompt surface minimal. CAMERA (QR scanner) and POST_NOTIFICATIONS
// (schedule-change push) are required and deliberately absent from this list.
export const BLOCKED_ANDROID_PERMISSIONS = [
  "android.permission.RECORD_AUDIO",
  "android.permission.READ_PHONE_STATE",
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO",
  "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
  "android.permission.ACCESS_MEDIA_LOCATION",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "android.permission.READ_CONTACTS",
  "android.permission.WRITE_CONTACTS",
  "android.permission.SCHEDULE_EXACT_ALARM",
  "android.permission.USE_EXACT_ALARM",
  "android.permission.USE_FULL_SCREEN_INTENT",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.USE_BIOMETRIC",
  "android.permission.USE_FINGERPRINT",
  "android.permission.ACCESS_WIFI_STATE",
  "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
  // Keep the advertising-ID permission stripped from the merged Android manifest.
  "com.google.android.gms.permission.AD_ID",
]

type CollectedDataPurpose = "AppFunctionality"

type CollectedDataType = [
  type: string,
  purposes: CollectedDataPurpose[],
  linked?: "linked",
]

// What TimeCalendar v4 collects without an account. A contact message carries
// the address of the student and the ids of their calendars, so all that carries
// these ids is linked too. Only crash data is not. Nothing is used for tracking,
// and Firebase Analytics is not bundled.
const COLLECTED_DATA_TYPES: CollectedDataType[] = [
  // FCM registration token (schedule-change push, only after notification consent).
  ["DeviceID", ["AppFunctionality"], "linked"],
  // Firebase Crashlytics.
  ["CrashData", ["AppFunctionality"]],
  // Optional feedback form: a reply-to email and the message itself.
  ["EmailAddress", ["AppFunctionality"], "linked"],
  ["CustomerSupport", ["AppFunctionality"], "linked"],
  // The link, the name and the school of each calendar.
  ["OtherUserContent", ["AppFunctionality"], "linked"],
  // v3 → v4 migration report.
  ["OtherDiagnosticData", ["AppFunctionality"], "linked"],
]

// The optional account adds an identity: its address, its id, and what the
// student saves in it. What carries a calendar
// identifier can be joined to it. Only crash data cannot.
const COLLECTED_DATA_TYPES_WITH_ACCOUNT: CollectedDataType[] = [
  ["DeviceID", ["AppFunctionality"], "linked"],
  ["CrashData", ["AppFunctionality"]],
  ["EmailAddress", ["AppFunctionality"], "linked"],
  ["UserID", ["AppFunctionality"], "linked"],
  ["OtherUserContent", ["AppFunctionality"], "linked"],
  ["CustomerSupport", ["AppFunctionality"], "linked"],
  ["OtherDiagnosticData", ["AppFunctionality"], "linked"],
]

// iOS PrivacyInfo.xcprivacy (App Store requirement since May 2024): the reasons
// of the code in the app's own binary. 1C8F.1 is the App Group that the app
// shares with its widget, and the widget has a manifest of its own
// (modules/schedule-widget/widget-ios). A library declares its own reasons:
// in the manifest of its framework, or in this one, where React Native adds them
// at `pod install`. A reason that Apple keeps for libraries (0A2A.1), or a use
// that we do not have, is therefore not listed.
export const iosPrivacyManifests = (withAccount: boolean) => ({
  NSPrivacyTracking: false,
  NSPrivacyTrackingDomains: [],
  NSPrivacyCollectedDataTypes: (withAccount
    ? COLLECTED_DATA_TYPES_WITH_ACCOUNT
    : COLLECTED_DATA_TYPES
  ).map(([type, purposes, linked]) => ({
    NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
    NSPrivacyCollectedDataTypeLinked: linked === "linked",
    NSPrivacyCollectedDataTypeTracking: false,
    NSPrivacyCollectedDataTypePurposes: purposes.map(
      (purpose) => `NSPrivacyCollectedDataTypePurpose${purpose}`,
    ),
  })),
  NSPrivacyAccessedAPITypes: [
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
      NSPrivacyAccessedAPITypeReasons: ["CA92.1", "1C8F.1"],
    },
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp",
      NSPrivacyAccessedAPITypeReasons: ["C617.1"],
    },
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime",
      NSPrivacyAccessedAPITypeReasons: ["35F9.1"],
    },
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace",
      NSPrivacyAccessedAPITypeReasons: ["E174.1"],
    },
  ],
})

// Native launch-screen colours: the @/theme `background` tokens (tokens.ts),
// pure white and pure black. The launch screen follows the system appearance,
// so it hands off to the first screen without a colour change unless the app's
// own theme setting overrides the system one.
const SPLASH_BACKGROUND_LIGHT = "#FFFFFF"
const SPLASH_BACKGROUND_DARK = "#000000"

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

const MIGRATIONS = "src/db/migrations/meta/_journal.json"

/**
 * The shape of the data that this version writes. It is a part of the runtime version,
 * so no update, rollback or restored phone runs older code on newer data (RELEASES.md).
 * A throw here stops the build, the publish and the rollback. In `fingerprint.config.js`
 * it would not: the library goes on without a word. The journal is read, because an
 * import would be hashed for the development app too.
 */
const readStoredData = () => {
  const journal = JSON.parse(
    fs.readFileSync(path.join(__dirname, MIGRATIONS), "utf8"),
  ) as { entries?: { tag?: string }[] }
  const migration = journal.entries?.at(-1)?.tag
  if (!migration) throw new Error(`No last migration in ${MIGRATIONS}`)
  return { syncFormat: SYNC_FORMAT, migration }
}

/**
 * The Apple Watch app is in the builds of a channel when watch/channels.json says so
 * (watch/README.md). `WATCH_APP=1` puts it in a build of the CI, which has no channel.
 */
const hasWatchApp = (channel: ReleaseOtaChannel | undefined): boolean => {
  const isAsked = process.env.WATCH_APP === "1"
  if (channel === undefined) return isAsked
  if (isAsked)
    throw new Error(
      "WATCH_APP is for a build without a channel: a store build reads watch/channels.json",
    )
  // Read, because Expo hashes an import, also while the watch app is off.
  const channels = JSON.parse(
    fs.readFileSync(path.join(__dirname, "watch/channels.json"), "utf8"),
  ) as Record<string, unknown>
  const isOn = channels[channel]
  if (typeof isOn !== "boolean")
    throw new Error(`watch/channels.json must say true or false for ${channel}`)
  return isOn
}

// What the watch app is built from. Expo hashes the plugin itself.
const WATCH_SOURCES = [
  "app",
  "widget",
  "core/Package.swift",
  "core/Sources",
].map((source) => path.join(__dirname, "watch", source))

/** The hash of the watch app: another watch app is another runtime version. */
const hashWatchApp = (): string => {
  const hash = createHash("sha1")
  const add = (file: string) => {
    if (path.basename(file).startsWith(".") || !fs.existsSync(file)) return
    if (fs.statSync(file).isDirectory()) {
      for (const name of fs.readdirSync(file).sort()) add(path.join(file, name))
      return
    }
    hash.update(path.relative(__dirname, file))
    hash.update(fs.readFileSync(file))
  }
  WATCH_SOURCES.forEach(add)
  return hash.digest("hex")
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
  const isWatchAppIn = hasWatchApp(otaChannel)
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
    // silently-incompatible OTA.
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
      // to the API, unencrypted MMKV, platform-standard Firebase crypto, no
      // proprietary algorithm). Sets ITSAppUsesNonExemptEncryption=false so store
      // submissions are pre-cleared without interactive prompts.
      //
      // iCloud Device Backup: expo-sqlite stores student-data.db in Documents/SQLite
      // and unencrypted react-native-mmkv stores student-data in Documents/mmkv.
      // Neither library sets NSURLIsExcludedFromBackupKey, so standalone student
      // data survives iPhone replacement automatically without a TimeCalendar
      // account. Firebase Installations stores credentials in device-only Keychain
      // items and only keeps a presence marker in UserDefaults; on a restored
      // iPhone the missing Keychain credentials cause Firebase to reset and mint a
      // fresh installation ID and FCM token cleanly, while app code never relies
      // on persisted Firebase IDs. HTTP/image caches live in Library/Caches, which
      // iOS excludes from backup. No extra Info.plist key or PrivacyInfo.xcprivacy
      // entry is needed.
      config: { usesNonExemptEncryption: false },
      privacyManifests: iosPrivacyManifests(accountTextsArePublic()),
      // APNs push entitlement (ADR 026). The RNFB messaging plugin does NOT inject
      // aps-environment (it only wires the Android notification icon). Set it per
      // build identity so Fastlane app-store exports match the distribution
      // provisioning profile directly without EAS credential rewriting.
      entitlements: { "aps-environment": isDev ? "development" : "production" },
      infoPlist: {
        // FCM background receive (ADR 026): remote-notification wakes the app for
        // background data messages so the top-level background handler can run.
        UIBackgroundModes: ["remote-notification"],
        // Test builds keep the time of each background step (modules/background-start).
        RecordsBackgroundSteps: backendEnvironmentCapability !== "production",
        // French is the app's primary market; English is the fallback. Both
        // localize the system permission strings via ./locales (InfoPlist.strings).
        CFBundleDevelopmentRegion: "fr",
        CFBundleLocalizations: ["fr", "en"],
        // Per-screen status bar styles come from react-native-screens' native
        // stack; the iOS 27 SDK requires view-controller-based appearance.
        UIViewControllerBasedStatusBarAppearance: true,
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
      // The app also answers to links that begin with its own identifier, on top
      // of the `scheme` above. Android only: Expo already adds the bundle
      // identifier on iOS, and a list in `scheme` would write it there twice.
      scheme: appId,
      googleServicesFile: googleServicesAndroid,
      // Explicitly pin Android Auto Backup and device-to-device transfer so
      // local-only SQLite + MMKV student data survives Android phone replacement.
      // Scoped by ./plugins/with-android-backup.js via fullBackupContent
      // (API <= 30) and dataExtractionRules (API 31+) allowlists so Firebase/FCM
      // prefs and caches are excluded. Changing this or the backup plugin updates
      // the runtimeVersion fingerprint automatically and does not affect the iOS
      // PrivacyInfo.xcprivacy manifest.
      allowBackup: true,
      // Android 13+ runtime notification permission (ADR 026), paired with the
      // runtime request in @/firebase requestNotificationPermission.
      permissions: ["POST_NOTIFICATIONS"],
      // Legacy migration reads only the app sandbox, the QR scanner never
      // records audio, and no feature needs storage, media, location, contacts,
      // exact alarms, biometrics or the Play install referrer.
      blockedPermissions: BLOCKED_ANDROID_PERMISSIONS,
      adaptiveIcon: {
        // The white field of the iOS icon behind the transparent calendar card.
        // Every layer comes from scripts/render-brand-assets.mjs.
        backgroundColor: "#FFFFFF",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      // Android 13+ predictive back (the back-to-home / cross-activity
      // preview). React Native 0.88 only routes it to JS on Android 16+;
      // ./plugins/with-android-predictive-back-compat.js covers Android 13-15.
      predictiveBackGestureEnabled: true,
    },
    // Localized iOS permission strings (InfoPlist.strings). Keys sit under `ios`
    // so Expo doesn't also copy them into Android strings.xml.
    locales: {
      fr: "./locales/ios-fr.json",
      en: "./locales/ios-en.json",
    },
    plugins: [
      "expo-router",
      "expo-localization",
      "expo-updates",
      // Explicit Android Auto Backup + D2D allowlist (SQLite, MMKV, and legacy
      // v3 Flutter migration files; excludes Firebase/FCM prefs and caches).
      "./plugins/with-android-backup.js",
      // The Apple Watch app and its widget. Listed only when they are in the build,
      // because Expo hashes every plugin listed here, for both platforms.
      // Before the schedule widgets: the last plugin changes the Xcode project first,
      // and `prebuild --no-clean` must find the targets in the same order.
      ...(isWatchAppIn ? ["./watch/app.plugin.js"] : []),
      // Home/lock screen schedule widgets (src/features/widgets). iOS: adds the
      // TimeCalendarWidget WidgetKit extension target and the
      // `group.<bundleIdentifier>` App Group on both targets, so each identity
      // has its own snapshot. Android: points the Glance widget's deep links at
      // this variant's scheme (the widget itself ships in the module library).
      // Set SCHEDULE_WIDGET_IOS=0 to opt out of the iOS extension target
      // (e.g. emergency rollback if store signing profiles are unavailable).
      [
        "./modules/schedule-widget/app.plugin.js",
        { ios: process.env.SCHEDULE_WIDGET_IOS !== "0" },
      ],
      "./plugins/with-android-release-signing.js",
      // Android's sampled memory checker can freeze a cold start on x86_64.
      "./plugins/with-android-gwp-asan-off.js",
      // Notification small icon + tint + the `schedule_changes` default channel
      // (created natively in MainApplication.kt). Flutter parity.
      "./plugins/with-android-notifications.js",
      // Opt-in LOCAL class reminders (src/features/class-reminders). Registered
      // explicitly so prebuild does not auto-apply it with default props (which
      // would add a development aps-environment). Remote push stays on RNFB:
      // `enableRemoteNotifications: false` leaves the per-identity
      // aps-environment above untouched, and with-android-notifications.js
      // removes expo's FirebaseMessagingService and points its local icon/tint
      // at the shared notification_icon resources. No icon/color props here on
      // purpose: those would write a second `notification_icon_color` resource
      // (a duplicate-resource build failure). It must stay AFTER
      // with-android-notifications.js — later-registered mods run first, so ours
      // re-applies the FCM meta-data and icon drawables after expo's.
      ["expo-notifications", { enableRemoteNotifications: false }],
      // Native runtime polish, each an idempotent template patch that fails
      // the prebuild loudly if its Expo-template anchor disappears. Android:
      // drop replayed Recents launch intents, keep DisplayMetricsHolder on the
      // activity density (split screen / external display), and route
      // predictive back to JS on Android 13-15. iOS: re-seed the CocoaPods UUID
      // allocator when CI restores a cached Pods.xcodeproj.
      "./plugins/with-android-fresh-launch-intent.js",
      "./plugins/with-android-window-display-metrics.js",
      "./plugins/with-android-predictive-back-compat.js",
      "./plugins/with-ios-cocoapods-uuid-cache.js",
      // Local SQLite (Drizzle migration runner lives in src/db). expo-sqlite and
      // react-native-mmkv v4/Nitro both link under the existing iOS
      // useFrameworks "static" set below — no new expo-build-properties (D8).
      // MMKV v4 autolinks with no plugin entry.
      "expo-sqlite",
      // Secure storage of the sign-in (src/storage/secure.ts).
      // ./plugins/with-android-backup.js keeps the backup rules (its allowlist
      // leaves secure storage out), and no Face ID text is declared because nothing
      // asks for biometrics.
      [
        "expo-secure-store",
        { configureAndroidBackup: false, faceIDPermission: false },
      ],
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
      // FCM push receive (Phase 06 Ship A, ADR 026). The native module autolinks
      // under the existing iOS useFrameworks "static" set below (no new
      // expo-build-properties); the escape if a pod breaks is ios.forceStaticLinking.
      // The plugin adds the iOS aps-environment entitlement at prebuild; the
      // UIBackgroundModes remote-notification (so background data messages wake the
      // app) and the Android POST_NOTIFICATIONS permission are declared below. These
      // are config-shape, prebuild-verified (R-1) — tsc/lint/Jest don't read them; a
      // real `expo prebuild` / device build is the proof. The entitlement/background
      // mode are OS-localized build-time config, NOT i18n catalog strings.
      // The icon/color props only silence the plugin's missing-icon warning:
      // the drawable, color and channel come from with-android-notifications.js.
      [
        "@react-native-firebase/messaging",
        {
          android: {
            notificationIcon:
              "./assets/images/android-notification-icon/xxxhdpi.png",
            notificationColor: "#E91E63",
          },
        },
      ],
      [
        "expo-build-properties",
        {
          // K-2 floors were iOS 15.1 / minSdk 24; SDK 56's own iOS minimum is
          // 16.4, so that is the effective floor.
          // useFrameworks "dynamic" is mandatory for @react-native-firebase 27:
          // Firebase Apple SDK 13 ships only through SPM, and RNFB's
          // firebase_spm.rb fails `pod install` on static pod linkage ("SPM +
          // static linkage is not supported" — each RNFB pod embeds its own
          // Firebase copy, which collides under static linking). If a
          // non-Firebase pod breaks as a dynamic framework, list it in
          // ios.forceStaticLinking; never list the RNFB pods there.
          ios: { deploymentTarget: "16.4", useFrameworks: "dynamic" },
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
          // Native static launch screen, drawn before any JS runs, so it cannot
          // read the @/theme tokens: SPLASH_BACKGROUND_* mirror them. The
          // calendar card alone, 100pt/dp wide on both platforms, in its light
          // or dark colours (scripts/render-brand-assets.mjs). On Android 12+
          // the system crops the icon to a 192dp circle, which the card fits.
          // src/features/splash/ui/splash-screen.tsx hides it once startup is
          // ready, with no JS overlay in between.
          backgroundColor: SPLASH_BACKGROUND_LIGHT,
          image: "./assets/images/splash-icon.png",
          imageWidth: 100,
          dark: {
            backgroundColor: SPLASH_BACKGROUND_DARK,
            image: "./assets/images/splash-icon-dark.png",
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
      // the import inert in production. All of `extra` is in the fingerprint: another
      // field or value is another runtime version.
      appVariant: isDev ? "development" : "production",
      // Perf-harness instrumentation (`CALENDAR_PAGING` logcat lines read by
      // mobile/perf/) is emitted only when this is true (src/config/variant.ts).
      perfVariant: isPerf,
      backendEnvironmentCapability,
      ...(!isDev && { storedData: readStoredData() }),
      ...(isWatchAppIn && { watchApp: hashWatchApp() }),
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
