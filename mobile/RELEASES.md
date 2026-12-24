# Mobile releases and OTA updates

The React Native app is not in production yet: v4 replaces the live Flutter app as an update to the same store listing. Builds, signing, uploads and OTA updates run through `@lyrolab/mobile-shared` (Fastlane underneath) and self-hosted xprem at `ota.timecalendar.app`. No EAS, no `expo.dev`.

Config of record: `app.config.ts`, `mobile-release.config.json`, `fastlane/Fastfile`, `.github/workflows/mobile-release.yaml`, `.github/workflows/mobile-ota.yaml`.

## Lanes

| Lane          | Env                                        | Identity   | OTA        | Goes to                                  |
| ------------- | ------------------------------------------ | ---------- | ---------- | ---------------------------------------- |
| `development` | `APP_VARIANT=development`                  | `.dev` app | disabled   | Simulator, debug APK, CI E2E             |
| `preview`     | `OTA_CHANNEL=preview`, no `APP_VARIANT`    | store app  | preview    | TestFlight internal, Play `internal`     |
| `production`  | `OTA_CHANNEL=production`, no `APP_VARIANT` | store app  | production | TestFlight / Play `internal`, then store |

- `preview` and `production` share the store identity and Firebase project. A preview install replaces the public app on that phone.
- A release config without `OTA_CHANNEL=preview|production` fails to resolve. `BACKEND_ENVIRONMENT_CAPABILITY` defaults to `production`; preview builds set `preview` (testers can switch backend).
- Each channel has its own xprem app, signing certificate (`codesigning/certs/`) and CI token, so a preview publish cannot reach production devices.

## Rules

1. **Never promote a build across channels.** The OTA channel is baked in at build time; a `preview` binary on a production track leaves store users on the preview channel. Play Console offers that promotion: never use it. The only promotion is inside the production lane (same production artifact from Play `internal` to production, or TestFlight to App Review). `release submit` refuses a manifest built for another channel.
2. **Submit the exact verified artifact.** `release build` records each artifact's SHA-256 in `build/releases/<channel>/release-manifest.json`; `release submit` re-hashes and never rebuilds.
3. **Release from `main`.** Store builds and production OTA reject refs not on `main`. Mark candidates with an annotated tag; there is no release branch.
4. **Build numbers come from the stores** (latest TestFlight build, Play version codes) plus one. Never set them by hand.
5. **Store submission, review and starting or widening a production rollout are human acts.**
6. **Native Calendar paging ships only on an owner go.** No store binary or OTA carrying it reaches users until the owner records a go verdict against the exact candidate SHA (Android 500-crossing and 30-minute soak from `perf/`, iOS rapid-swipe and screen-reader checks). A changed candidate needs new evidence.
7. **Production needs the phone checks of the exact commit.** A production update, build or submission stops when "CI mobile checks" failed, still runs or never ran on it. A commit that changes nothing of the phone has no run: choose the last one that has, or start the checks on a tag at this commit. The preview channel and a production rollback do not wait for them.

## Fingerprint runtime policy

`runtimeVersion: { policy: "fingerprint" }`: an OTA bundle only reaches binaries with a matching native fingerprint. Any native change (native dependency, config plugin, permission, entitlement, SDK bump, icon, name, OS floor) needs a new store build. An update nobody receives usually means the fingerprint moved. Batch native changes. Check from `mobile/`:

```bash
OTA_CHANNEL=preview BACKEND_ENVIRONMENT_CAPABILITY=preview pnpm exec expo-updates fingerprint:generate --platform ios
```

## Store builds

**GitHub Actions: Mobile release** (`workflow_dispatch`). Inputs: `profile` (`preview` | `production`), `platform` (`all` | `ios` | `android`), `ref`, `submit` (default `false`), `artifact_run_id`, `ios_runner` (else `vars.MOBILE_IOS_RUNNER`, else `xcode-27`). Runs are serialized.

1. Dispatch with `submit: false`: builds, signs, writes the manifest, keeps one artifact per platform for 7 days.
2. Verify those artifacts on physical devices. For Android, also read the manifest of the production artifact: `bundletool dump manifest --bundle <file>.aab --xpath /manifest/application/@android:gwpAsanMode` must print `never` or `0`; an empty line means the attribute is missing.
3. Dispatch with `submit: true`, `artifact_run_id: <build run id>`, same `profile` and `platform`: uploads the exact artifacts.

`submit: true` alone builds and uploads in one run.

**Automatic preview builds.** With `MOBILE_OTA_AUTO_PREVIEW=true`, a push to `main` that publishes a preview update (see [OTA updates](#ota-updates)) dispatches a submitted preview build for each platform whose fingerprint has no successful preview build yet. Failures retry on the next push. The internal TestFlight group auto-distributes, so the config names no groups.

**Local** (iOS needs macOS), from `mobile/`:

```bash
pnpm exec mobile-shared release build  --channel preview --platform ios
# verify on devices, then upload the same artifact:
pnpm exec mobile-shared release submit --channel preview --platform ios
# a CI artifact you downloaded:
pnpm exec mobile-shared release submit --channel preview --platform android --manifest <dir>/preview/release-manifest.json
```

`release build` needs a clean tree and reads:

- iOS: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH` or `ASC_KEY_CONTENT`, `MATCH_GIT_URL`, `MATCH_PASSWORD`.
- Android: `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `GOOGLE_PLAY_JSON_KEY_PATH`.

Without `ANDROID_KEYSTORE_PATH`, Gradle signs with the debug keystore (dev and E2E only; never upload it). `pnpm run verify:ios-device-contract` checks the generated native projects without leaving them behind.

## OTA updates

The client checks on launch without blocking, downloads in the background and applies silently on the next return to foreground. On a device, background and reopen the app to pick an update up.

**Preview.** Pushes to `main` touching `mobile/**` or `client-core/**` publish automatically (with `MOBILE_OTA_AUTO_PREVIEW=true`). A document, `client-core/test/**` and `client-core/examples/**` do not count. Neither does a change of `pnpm-lock.yaml` alone: it leaves with the next change of the phone. To test unmerged JS, dispatch **Mobile updates** with `channel=preview` and `ref` set to a branch, tag, SHA or `#<PR>` (no forks). Preview has no rollback: publish a good ref.

**Production.** Dispatch **Mobile updates** with `channel=production` and either `action=publish` (`ref` on `main`, default the last successful preview publish; `rollout` 1 to 100, default 10) or `action=rollback`.

Procedure: run it on `preview` on a real device first, publish at a low rollout, watch Crashlytics and adoption, widen. If crashes rise, roll back first. Never use OTA for a native change or to undo a database migration.

Local equivalent (CI is the normal path):

```bash
XPREM_TOKEN=<token> pnpm exec mobile-shared ota publish --branch preview --channel preview \
  --env OTA_CHANNEL=preview --env BACKEND_ENVIRONMENT_CAPABILITY=preview
```

**Update signing.** xprem signs with a per-app private key in its encrypted store; only public certificates are committed. Never run `expo-updates codesigning:generate`: it makes a trust root xprem does not use. Certificates are embedded in binaries, so replacing one (they expire in 2036) needs new store builds.

## Signing and credential custody

No code enforces this; keep it true.

- **Android.** Play App Signing is on: Google holds the app-signing key. The owner holds the upload key (the one the Flutter app used) with backups. **Never request an upload-key reset**: nothing is lost and a reset voids the backups.
- **iOS.** Fastlane `match` (`appstore`, read-only in CI) from a private certificates repository. The Flutter app's `app/ios/fastlane` uses the same Apple team: check it before revoking a distribution certificate.
- **Never commit** keystores, `.p8`/`.p12` files, service-account JSON, the match URL or passphrase, or xprem tokens. A local Play key goes in the gitignored repo-root `ci/keys/`. Secret names are in the two workflow files.
- **Recovery inventory**, in the owner's password manager with a recovery owner: App Store Connect API key, match repository and passphrase, upload key, Play service account, xprem tokens.

## v4 cutover (owner-only)

1. Capture and frame store screenshots, then enter the `store/` listings, privacy answers and graphics in both consoles (`store/README.md`).
2. Set the EU Digital Services Act trader status in both consoles.
3. Create the Play internal tester list and attach it to the `internal` track.
4. Build a **production-channel** candidate from a tagged commit on `main` and submit it to TestFlight and Play `internal`.
5. On one iPhone and one Android phone: install the live Flutter app, add representative data, update to the candidate, confirm it all carried over. Check the installed Android signer against the app-signing certificate in Play Console > App integrity. On Android, add the home screen widget, check that it shows classes, then tap one and check that it opens that class. On a real Android phone, after Android has stopped the app with the app still in recents, check that a widget tap and a push tap open the right screen. With a phone in USB debugging, `adb shell am kill <app id>` while the app is in the background does what Android does: check that the process is gone (`adb shell pidof <app id>` prints nothing) and that the app is still in recents, then tap.
6. Verify Crashlytics, Analytics and the migration report on that build; rehearse a production OTA publish and rollback.
7. Send that exact build to App Review; promote that same Play release from `internal` to production. Start a small staged rollout, watch, widen.

After release, rollback is containment: halt the staged rollout, roll back or fix by OTA for JS-only defects, or ship a higher-numbered native build. Keep the Flutter signing assets until v4 is stable.

## Development build on a fresh install

With `pnpm start` running: on Android, `adb reverse tcp:8081 tcp:8081` then open `timecalendar-dev://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081`; on iOS, `xcrun simctl openurl booted "timecalendar-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"` twice (the first only answers the "Open in" prompt).
