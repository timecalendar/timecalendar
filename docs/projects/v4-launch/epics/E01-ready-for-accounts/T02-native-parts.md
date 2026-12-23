---
kind: ticket
id: T02
epic: E01
status: planned
traces-to: [P01]
depends-on: []
size: S
confidence: high
---

# T02: [timecalendar] The app holds the native parts sign-in will need

## Outcome

The v4.0 build contains secure storage, and answers to links that begin with its own identifier. A student sees no
difference, and the version with accounts adds no native part for sign-in.

## Scope

- `expo-secure-store`, in the version chosen by `expo install`, with `configureAndroidBackup: false` and
  `faceIDPermission: false`. No code uses it yet.
- On Android, the app also answers to its identifier: `fr.samuelprak.timecalendar://`, and `.dev` or `.perf` for these
  variants. iOS already does. `android.scheme` adds it without writing it twice on iOS.
- `timecalendar` stays the first address. The widgets read it from the configuration.
- Configuration tests for the three variants: exact list of addresses on both systems, our own backup rules, no Face ID
  text, no biometric permission.

## Definition of done

- Both addresses open the app on both systems.
- The permissions and backup rules of the Android release build are the same as before.

## Acceptance and verification

- `mobile/app.config.test.ts`, on the generated configuration of each variant.
- `pnpm run verify:ios-device-contract`.
- Permissions of the Android release build before and after, in the pull request.
- On an emulator, `fr.samuelprak.timecalendar.dev://calendar` opens the same screen as `timecalendar-dev://calendar`.
- Native fingerprints before and after, in the pull request. Both change, once.

## Product QA

QA: required, because it changes the native app of every tester. On an Android emulator: update over the previous build
with data, then open the app from a widget and from a notification.

## Likely work sites and reading

- `mobile/app.config.ts`: `scheme`, `android`, `plugins`, `BLOCKED_ANDROID_PERMISSIONS`
- `mobile/modules/schedule-widget/app.plugin.js:39`, which reads the first address
- `mobile/plugins/with-android-backup.js`
- [N01](../../research/N01-native-parts.md), the change already tried, with its results

## Size and confidence drivers

The change was applied on a copy of `main` and its configuration inspected. A full build was not made. The
configuration types accept `android.scheme`.
