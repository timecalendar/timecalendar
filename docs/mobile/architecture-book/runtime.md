# Runtime & native baseline

> Rules that can be encoded link to their enforcing gate (per R-1); the rest is here because it can't be.

## Runtime baseline

- **Expo SDK 56** (React Native **0.85.3**). New Architecture + Hermes are SDK defaults and the **only** supported mode.
- **`expo-dev-client`**: local builds are development builds, **never** Expo Go.
- **Expo Router** is the navigation backbone.
- **Platform scope: iOS + Android only — there is no web target** (ADR [007](./decisions/007-drop-web-target.md)). No `app.config.ts` `web` block, no `"web"` script, no `react-dom` / `react-native-web` deps. `Fonts` carries `ios` / `default` only (`Fonts.mono` resolves on both). The `@/hooks/use-color-scheme` seam stays; Metro resolves the bare `.ts` on both platforms. Re-add web only deliberately, with its own design, if a real web roadmap appears.

## Project placement

- `mobile/` is a member of the **root pnpm 12 workspace** (`pnpm-workspace.yaml`: `web`, `server`, `mobile`, `openapi/javascript`, `openapi/scripts`) with one root `pnpm-lock.yaml` and `virtualStoreType: global` (ADR [082](./decisions/082-root-pnpm-workspace.md)). pnpm links each project in isolation, so Expo's exact `react` pin never shares a hoisted tree with Next's. This closes the earlier standalone-npm-project placement, whose revisit trigger was the move to pnpm.
- Dependency settings live in the root `pnpm-workspace.yaml`, not in `mobile/`: `allowBuilds`, `minimumReleaseAgeExclude`, `overrides`, and `packageExtensions` for imports a package leaves undeclared (the global store resolves only declared dependencies; Metro fails on the rest). _Gate:_ `pnpm install --frozen-lockfile` and the Metro bundle in CI.
- Install from the repository root (`pnpm install`); CI installs with `--filter mobile`.

## TypeScript

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` on top of `expo/tsconfig.base`; `pnpm run typecheck` (TypeScript 7 via the `typescript7` alias) must stay clean. _Gate:_ `mobile/tsconfig.json`.

## Native projects: CNG

- `mobile/ios/` and `mobile/android/` are **generated, gitignored, never hand-edited**. All native config flows through `app.config.ts` + config plugins; `npx expo prebuild --clean` is the only way native projects change.
- **iPhone + iPad, portrait + landscape + resized windows** is the native platform contract (ADR [042](./decisions/042-iphone-ipad-portrait-contract.md)). `mobile/app.config.ts` owns orientation, families, full-screen policy, and the iOS 16.4/Android API 24 floors. Source tests cover every variant; `cd mobile && pnpm run verify:ios-device-contract` proves disposable iOS/Android output has families `1,2`, portrait plus both landscapes, no effective iPad full-screen requirement, and no Android portrait/resize lock.

## Native deps & permission config

Most native deps **autolink with no `plugins` entry** (`react-native-mmkv` v4/Nitro, `expo-crypto`, `expo-sqlite`'s module). A dep needs a `plugins` entry only to inject **native config a plugin owns** — most often **permission strings** a missing of which is an App Store rejection / runtime crash. These strings are **config-shape, prebuild-verified (R-1)** — `tsc`/lint/Jest don't read them; a real `expo prebuild` / e2e build is the proof. They are **build-time config, OS-localized** from the Info.plist/manifest — **not** i18n catalog strings (so the no-hardcoded-strings rule doesn't apply to them).

- **`expo-camera`** (the QR scanner, `src/features/calendar-sources`; ADR [017](./decisions/017-qr-scan-camera.md)). Native module **autolinks**; the `plugins` entry `["expo-camera", { cameraPermission, recordAudioAndroid: false }]` injects only the iOS `NSCameraUsageDescription` and gates the barcode scanner. **`recordAudioAndroid: false` is mandatory** — the plugin **defaults it to `true`**, which would add `RECORD_AUDIO` to the Android manifest; QR scanning never records audio, so we disable it (no `microphonePermission` either). Links under the existing iOS `useFrameworks: "dynamic"` set (no new `expo-build-properties`; mandatory for RNFB 27, see [firebase.md](./firebase.md)); the escape if this pod breaks as a dynamic framework is listing it in `ios.forceStaticLinking`. Verified by `expo prebuild` / e2e (config-shape) — see the inbox DoD note; mocked under Jest (`jest/setup-expo-camera.ts`).
- **`@react-native-firebase/messaging`** (FCM push receive, behind the `@/firebase` seam; ADR [026](./decisions/026-fcm-messaging-seam.md)). Native module **autolinks**; the plugin entry wires only the Android notification icon, so the push config is **declared in `app.config.ts`**: iOS `ios.entitlements["aps-environment"]` (the plugin does NOT inject it) + `ios.infoPlist.UIBackgroundModes: ["remote-notification"]` (background data messages wake the app for the top-level background handler); Android `android.permissions: ["POST_NOTIFICATIONS"]` (the Android 13+ runtime permission, paired with the runtime request in the seam's `requestNotificationPermission`). Links under the existing iOS `useFrameworks: "dynamic"` set (no new `expo-build-properties`); RNFB 27 requires that dynamic linkage and its pods must never be listed in `ios.forceStaticLinking` (see [firebase.md](./firebase.md)). Verified by `expo prebuild` (config-shape — the entitlement, background mode, and permission land in the generated projects); real push **receipt** is device-only (`docs/react-native-migration/inbox/2026-06-17-fcm-push-receive-device-verification.md`). Mocked under Jest (`jest/setup-firebase.ts`). The notification drawable, tint and the `schedule_changes` default channel come from `plugins/with-android-notifications.js` ([eas.md](./eas.md) → Store compliance contract).
- **`react-native-pager-view` 8.0.1** (the onboarding carousel; ADR [036](./decisions/036-native-onboarding-pager.md)). It autolinks `UIPageViewController` on iOS and `ViewPager2` on Android, adds no permission and needs no `app.config.ts` plugin. Its native code changes the runtime fingerprint, so pre-change development/EAS binaries cannot receive this carousel as an OTA; build a fresh binary. Jest owns an imperative suite-wide mock in `jest/setup-pager-view.ts`.
- **`react-native-keyboard-controller` 1.22.7** (keyboard avoidance for every form, behind
  `KeyboardSafeActionLayout` in `@/design`; the version Cotto ships on Expo SDK 58). It autolinks,
  adds no permission and needs no `plugins` entry. `<KeyboardProvider>` is mounted once in
  `src/app/_layout.tsx`, inside `GestureHandlerRootView`. The layout uses the library's
  `KeyboardAvoidingView` with `behavior="padding"` and `automaticOffset` on both platforms: the
  view reads its window position natively, so the sibling action region rides the keyboard frame
  by frame on iOS and Android edge-to-edge with no `measureInWindow` / `keyboardDidShow`
  arithmetic. React Native's `KeyboardAvoidingView` is a lint error (`no-restricted-imports`).
  Jest loads the library's own mock (`jest/setup-keyboard-controller.ts`): it renders the
  components as plain Views, so tests pin the props handed to the library and the real overlap is
  a device check.
- **Local Expo modules under `mobile/modules/`** autolink from their `expo-module.config.json`
  with no `plugins` entry: `calendar-focus-observer`, `legacy-migration-source` and
  `compose-semantics`. `compose-semantics` is Android-only: it registers the
  `timecalendarSemantics` modifier in Expo UI's `ModifierRegistry` (content description,
  `Role.Button` for `NativeListRow`, ADR [073](./decisions/073-list-row-family.md), and a
  `heading` flag for the `NativeListHeader` title). Its Gradle
  build applies the Kotlin Compose compiler plugin and depends on Expo UI at the installed
  version (the `:expo-ui` project when it is built from source, else its published artifact),
  `androidx.compose.ui:ui-android` at Expo UI's Compose version, and `react-android`: since
  `@expo/ui` 58 a modifier config is a `Map<String, Dynamic>`, and Expo UI keeps `react-android`
  as an `implementation` dependency, so the module declares it to see `Dynamic`. It reads a config
  value only when its `ReadableType` is `String`; absent, null or other types mean "not set".
  `ModifierRegistry` is not a
  documented public API: an `@expo/ui` bump re-checks the `register` signature, and the Android
  E2E build and flow 03's description assertion prove it.
- **`expo-haptics`** (best-effort native feedback through the `haptics` helper in `@/design`) and **`expo-network`** (reachability for TanStack Query's `onlineManager`, [data.md](./data.md) → Query runtime) autolink with no `plugins` entry and need no permission string. Both are mocked per suite under Jest.
- **Runtime-polish config plugins** (`mobile/plugins/`, adapted from T3 Code, MIT). Each patches the CNG template idempotently and throws a named error at prebuild if its anchor disappears; unit tests run against the pristine SDK 58 template in `mobile/plugins/__fixtures__/sdk58/` (regenerate it after an Expo bump, see its README).
  - `with-android-fresh-launch-intent.js` — swaps a launch intent replayed from Recents (`FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY`) or after an activity recreation for a plain launcher intent before `super.onCreate`, so an old deep link or notification tap does not reopen. The `expo-development-client` URL is kept.
  - `with-android-window-display-metrics.js` — re-publishes the activity density into `DisplayMetricsHolder` after root-view creation, rotations and configuration changes (split screen, foldables, external displays), so touches and text measure at the density layout uses.
  - `with-android-predictive-back-compat.js` — `android.predictiveBackGestureEnabled` is **on**. React Native 0.88 only registers its `OnBackPressedDispatcher` callback on Android 16 with targetSdk 36 (`AndroidVersion.isAtLeastTargetSdk36`), so the plugin registers one for API 33–35 and guards the template's `invokeDefaultOnBackPressed` against dispatcher recursion. It is a no-op when the flag is off.
  - `with-ios-cocoapods-uuid-cache.js` — re-seeds the CocoaPods UUID allocator at the top of `post_install`, so a CI-restored `Pods.xcodeproj` cannot hand React Native's SPM integration a UUID already in use.
- **Reanimated static feature flags** (`mobile/package.json` → `reanimated.staticFeatureFlags`). `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` and `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` are on: non-layout animated props (transform, opacity) reach the native views on the UI thread without a shadow-tree commit. They are compiled into the native library, so changing them changes the runtime fingerprint and needs a fresh binary. Layout props such as `height` still commit through the shadow tree.

## App identity: `APP_VARIANT`

- Dynamic `app.config.ts`, switched on `APP_VARIANT`:
  - unset / `production` → `fr.samuelprak.timecalendar` / "TimeCalendar" / scheme `timecalendar` — **preserves store identity** (RN ships as an _update_ to the Flutter app).
  - `development` → `fr.samuelprak.timecalendar.dev` / "TimeCalendar (Dev)" / scheme `timecalendar-dev` — **coexists** with the store app on devices.
  - `perf` → `fr.samuelprak.timecalendar.perf` / "TimeCalendar (Perf)" / scheme `timecalendar-perf` — the development runtime (dev Firebase, `extra.appVariant: "development"`, OTA off) built as a profileable Gradle release APK for `mobile/perf/`. Its prebuild-only plugin (`mobile/perf/with-perf-build.js`) adds `<profileable android:shell="true"/>`, Reanimated profiling and a perf client cloned from the dev `google-services.json`. No `eas.json` profile sets it; it is built on the Android build host only (`mobile/perf/README.md`).
- The `ios` / `android` / `start` npm scripts set `APP_VARIANT=development`. Switching variants requires `expo prebuild --clean`.
- The `.dev` identifier needs its own Firebase registration (owned by the Firebase setup).

## Backend capability (independent from identity and OTA)

- `extra.backendEnvironmentCapability` is parsed from the dedicated build input into
  `development | preview | production`; missing or malformed input fails closed to production.
- Development allows local/preproduction/production and defaults local; preview allows
  preproduction/production and defaults preproduction; production is locked to production.
- This capability is never inferred from `APP_VARIANT`, Firebase, scheme, `__DEV__`, bundle id or
  OTA metadata. Config matrix tests and `src/config/backend-environment.test.ts` enforce the split.
- `EnvironmentRuntimeGate` inspects the reset journal before mounting Query, routes, startup sync
  or notification registration. Recovery rolls forward idempotently; its watchdog must never
  bypass an incomplete destructive reset (ADR [043](./decisions/043-backend-environment-reset.md)).

## Minimum OS floors

- **Effective floors: iOS 16.4 / Android API 24** (ADR [002](./decisions/002-minimum-os.md)). K-2 set iOS 15.1, but SDK 56's own minimum deployment target is 16.4, which prevails (K-2's "SDK raises its own minimum" clause). Android's SDK minimum (21) is below our 24, so the K-2 floor stands there.
- Encoded in `app.config.ts` via `expo-build-properties` — **kept explicit even where redundant**: documents intent, survives SDK default drift.
- Liquid Glass degradation baseline: iOS 16.4–25 → non-glass fallback; iOS 26+ → Liquid Glass.
