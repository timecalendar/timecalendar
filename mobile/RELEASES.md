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
8. **Every build and update records the edits of the student.** With an account, an edit and its place in the queue are saved together (`src/db/account-hooks.ts`). An edit made in a version without the queue is never sent, so no build and no update may lack it, preview included: every version of the channel then remembers the edits, also after a rollback. In production, `src/db/write-paths.json` must be empty too: each line of it is a write that avoids the queue. `scripts/check-release.js` refuses both, on the exact commit. A branch from before the queue needs `main` merged into it first.
9. **No older code on newer data.** A version that adds a migration or raises the sync format goes out through the stores, with a runtime version of its own: both numbers are part of it (`extra.storedData` in `app.config.ts`). So no update, no rollback and no restored phone runs older code on newer data, and the repair is always a new update forward. The runtime version does not see a new shape inside a value that exists already, a setting in MMKV for example: older code must be able to read it. The schema of the first release is `0000_first_release`: never change or replace it, add a migration after it.

## Fingerprint runtime policy

`runtimeVersion: { policy: "fingerprint" }`: an OTA bundle only reaches binaries with a matching native fingerprint. Any native change (native dependency, config plugin, permission, entitlement, SDK bump, icon, name, OS floor), a new migration and a higher sync format each need a new store build. An update nobody receives usually means the fingerprint moved. Batch native changes. Check from `mobile/`:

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

A rollback returns each phone to the bundle built into its store app, not to the update before. It reaches only the phones with the runtime version of its `ref`: give a commit that has the runtime of the phones to repair. Without a `ref` it takes the commit of the dispatch, which can already have another one. A `publish` too reaches only the phones with the runtime version of its commit: once `main` has another one, a fix for the older phones needs a new store build.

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

## Volunteers (owner-only)

50 to 200 students try the version with accounts for two weeks, before everyone. When to invite them, and when to stop: [after delivery](../docs/projects/cloud-sync/roadmap.md#after-delivery). A volunteer's phone gets the store app itself, with real data, so the build is a **production-channel** one, never a preview one.

Before both stores:

1. Set `ACCOUNT_TEXTS_DATE`, then build: [published-texts.md](../docs/projects/cloud-sync/published-texts.md#before-setting-the-date). The date changes the build fingerprint, so a build made before it gets no more updates over the air.
2. Follow [With the optional account](store/README.md#with-the-optional-account) for the forms. Google's Data safety form covers closed tests ([page](https://support.google.com/googleplay/android-developer/answer/10787469)).
3. Submit the production build as usual. It lands in TestFlight and on the Play `internal` track.

**iPhone and iPad: an external TestFlight group** ([invite external testers](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/)).

1. App Store Connect > the app > TestFlight. An internal group must exist first.
2. Test Information: a beta description, a feedback address (hello@timecalendar.app), and the review account with the notes of `store/with-account/review-notes.md` ([page](https://developer.apple.com/help/app-store-connect/test-a-beta-version/provide-test-information)).
3. Next to External Testing, add a group named `Volunteers`. Add the build, write What to Test, and submit it for review.
4. Apple reviews the first build of a version in full. Later builds of the same version may not need it, so keep the version number during the two weeks.
5. Once it is approved, create the public link of the group and set its tester limit to 200. Send the link to the volunteers, who install TestFlight first.
6. A build works 90 days in TestFlight. Remove the group's link when the two weeks end.

**Android: a closed test track** ([set up a closed test](https://support.google.com/googleplay/android-developer/answer/9845334)).

1. Play Console > Test and release > Testing > Closed testing > Create track, named `volunteers`.
2. Testers: an email list, or a Google Group that volunteers join themselves. Add hello@timecalendar.app for the feedback.
3. Create a release on this track with the build that is already on `internal` (Add from library, [page](https://support.google.com/googleplay/android-developer/answer/9859348)), and send it for review. This stays inside the production lane, so rule 1 holds.
4. When the release says Published, copy the opt-in link and send it. The link can take some hours to work. Each volunteer opens it, accepts, then installs or updates from Google Play.
5. Somebody on the internal test leaves it before joining this one. Volunteers cannot leave a public review.
6. For everyone, release the same build to production. A volunteer who stays on the track gets whichever version has the highest version code.

To stop a test: expire the build in TestFlight, which stops new installs ([page](https://developer.apple.com/help/app-store-connect/test-a-beta-version/stop-testing-a-build/)), and pause the track in Play Console, which leaves the app on the phones without updates. To switch accounts off for everybody at once, use the switches of [D11](../docs/projects/cloud-sync/decisions/D11-restore-pause-versions.md), not a release.

## Phones with a test build from before the first release

The test builds before `0000_first_release` kept their data in `timecalendar.db` and in the default MMKV store. This version reads neither: it uses `student-data.db` and the store `student-data`. The phone of a tester starts again, as after the old app:

- The calendars, tasks, events and settings of the test builds are gone from the app. An account still has what was sent to it, and gives it back after a new sign-in.
- A phone that also had the Flutter app imports its old data again. When the app then asks at the sign-in, choose **Do not add** if the account must stay as it is.
- Turn off the timetable alerts, with a connection, before this update. The new build counts its registrations from zero, and the server ignores a lower count: after an update without a connection, a phone can stay registered for its old calendars. Deleting the app, or clearing its data, also solves it, but also removes the data of the Flutter app from the phone.
- "Erase my data" does not remove the two old files. To remove them, clear the data of the app in the Android settings, or delete the app on an iPhone. A restored Android backup can bring them back, and nothing reads them.

A phone with the Flutter app alone never had these two files, and nothing changes for it.

## v4 cutover (owner-only)

1. Capture and frame store screenshots, then enter the `store/` listings, privacy answers and graphics in both consoles (`store/README.md`).
2. Set the EU Digital Services Act trader status in both consoles.
3. Create the Play internal tester list and attach it to the `internal` track.
4. Build a **production-channel** candidate from a tagged commit on `main` and submit it to TestFlight and Play `internal`. Before the build, check step 5 of "After delivery" in the [Cloud sync roadmap](../docs/projects/cloud-sync/roadmap.md): it says what this commit must contain. Then record again what this app asks of the server, over the recordings of `phone-4.0.0`: [Add the recordings of a new version](../server/README.md#add-the-recordings-of-a-new-version).
5. On one iPhone and one Android phone: install the live Flutter app, add representative data, update to the candidate, confirm it all carried over. Check the installed Android signer against the app-signing certificate in Play Console > App integrity. On Android, add the home screen widget, check that it shows classes, then tap one and check that it opens that class. On a real Android phone, after Android has stopped the app with the app still in recents, check that a widget tap and a push tap open the right screen. With a phone in USB debugging, `adb shell am kill <app id>` while the app is in the background does what Android does: check that the process is gone (`adb shell pidof <app id>` prints nothing) and that the app is still in recents, then tap.
6. Verify Crashlytics, Analytics and the migration report on that build; rehearse a production OTA publish and rollback.
7. Send that exact build to App Review; promote that same Play release from `internal` to production. Start a small staged rollout, watch, widen.

After release, rollback is containment: halt the staged rollout, roll back or fix by OTA for JS-only defects, or ship a higher-numbered native build. Keep the Flutter signing assets until v4 is stable.

## Development build on a fresh install

With `pnpm start` running: on Android, `adb reverse tcp:8081 tcp:8081` then open `timecalendar-dev://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081`; on iOS, `xcrun simctl openurl booted "timecalendar-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"` twice (the first only answers the "Open in" prompt).
