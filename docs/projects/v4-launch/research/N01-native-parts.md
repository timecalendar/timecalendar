# N01: The native parts, tried on a copy of main

Date: 2026-12-23. Commit: `02f4ed27`. A copy of the repository outside the checkout, dependencies from the lockfile, then the
change applied step by step with the production settings (`OTA_CHANNEL=production`). Nothing was built or installed on a
device.

## Addresses the app answers to

From `expo config --type introspect`:

| Configuration | iOS | Android |
| --- | --- | --- |
| `main` today | `timecalendar`, `fr.samuelprak.timecalendar` | `timecalendar` |
| `scheme: ["timecalendar", "fr.samuelprak.timecalendar"]` | The second one appears twice | Both |
| `scheme: "timecalendar"` and `android.scheme` with the identifier | Same as today | Both |

`exp+timecalendar` and the Google address of Firebase are also there, before and after.

## `expo-secure-store` 58.0.4

With `configureAndroidBackup: false` and `faceIDPermission: false`:

- `NSFaceIDUsageDescription` is absent.
- `USE_BIOMETRIC` and `USE_FINGERPRINT` stay marked for removal by our own list.
- `fullBackupContent` and `dataExtractionRules` still point to `timecalendar_backup_rules` and
  `timecalendar_data_extraction_rules`. These rules only include listed paths, so secure storage is left out.

The library's documentation asks for the same two options when an app has its own backup rules
([Expo, SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)).

## What else sign-in needs

Nothing native. `expo-auth-session` 58.0.21, the sign-in library planned in [Cloud sync](../../cloud-sync/README.md), contains
only JavaScript. The native packages it uses (`expo-web-browser`, `expo-crypto`, `expo-linking`, `expo-application`) are
already in the app.

## Native fingerprints

From `expo-updates fingerprint:generate`:

| Step | iOS | Android |
| --- | --- | --- |
| `main` | `01ac8c70` | `027fd269` |
| With the second address, list form | `da52eb5d` | `78ca422a` |
| And with secure storage: the future v4.0 | `4f974ba4` | `72d18625` |
| Same native parts, plus `fingerprint.config.js` with one extra source: the future version with accounts | `43bb79f0` | `654db194` |
| `fingerprint.config.js` removed again | `4f974ba4` | `72d18625` |

**What it proves:** one file separates the update channel of the version with accounts from the one of v4.0, on the real
project, and removing the file gives back exactly the channel of v4.0.

**What it does not prove:** that the built apps start, or that the permissions merged by the Android build are unchanged. T02
checks both.
