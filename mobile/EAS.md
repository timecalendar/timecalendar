# EAS — build, submit, and over-the-air updates

For the release flow, signing custody and readiness audit, start with
[`docs/mobile/releases/`](../docs/mobile/releases/README.md). The binding rules are the
Architecture Book's [EAS / distribution](../docs/mobile/architecture-book/eas.md) page and
ADRs [006](../docs/mobile/architecture-book/decisions/006-eas-distribution.md) /
[037](../docs/mobile/architecture-book/decisions/037-self-hosted-ota-runtime.md) /
[040](../docs/mobile/architecture-book/decisions/040-local-store-builds-and-store-preview.md) /
[042](../docs/mobile/architecture-book/decisions/042-iphone-ipad-portrait-contract.md).
This file describes the committed configuration and the commands.

Store binaries are built **locally on the macOS host** with `eas build --local` (ADR 040). EAS
is the credential authority and the upload transport; it does not run our builds. Builds are
requested deliberately for a named commit and profile — nothing about merging to `main` builds
or uploads anything.

## Profiles ↔ channels ↔ variants

Three build profiles in [`eas.json`](./eas.json), split along the `APP_VARIANT`
identity line (not a third identity — design D1):

| Profile       | `APP_VARIANT` | `OTA_CHANNEL` | Identity / Firebase                         | Distribution | Artifacts                         | Audience                            |
| ------------- | ------------- | ------------- | ------------------------------------------- | ------------ | --------------------------------- | ----------------------------------- |
| `development` | `development` | —             | `…timecalendar.dev` / `timecalendar-dev`    | `internal`   | iOS **simulator** + Android APK   | Us, at a laptop                     |
| `preview`     | _(unset)_     | `preview`     | `…timecalendar` / `timecalendar-samuelprak` | `store`      | store **.ipa** + Android **.aab** | TestFlight internal / Play internal |
| `production`  | _(unset)_     | `production`  | `…timecalendar` / `timecalendar-samuelprak` | `store`      | store **.ipa** + Android **.aab** | App Store / Play production         |

The independent `BACKEND_ENVIRONMENT_CAPABILITY` is respectively `development`, `preview` and
`production`. It does not select identity, Firebase or OTA delivery. Preview defaults to
preproduction and exposes fixed preproduction/production choices; production is locked and renders
no selector.

- `development` is the fast inner loop: `developmentClient: true`, simulator + APK, no
  signing needed. It carries the `.dev` id, the dev Firebase project, and the dev-variant
  network exceptions (cleartext / local-networking). It is the **only** non-store profile.
- `preview` is the internal-tester track. It builds the **real production identity** so
  testers run the thing we ship and their crashes/analytics land in
  `timecalendar-samuelprak`. TestFlight and Play internal testing distribute the production
  app record, so a store-distributed build is required — there is no direct-install artifact
  and no audience for one (ADR 040).
- `production` is the store track. Same artifacts, different channel and audience.
- A future `beta` profile/channel (TestFlight external + Play closed testing) lands **after**
  the 4.0 cutover: 4.0 ships to everyone at parity, and only later features go to beta first.

Only `development` sets `APP_VARIANT`; `preview`/`production` omit it so they take the
production default in `app.config.ts`. Release config requires exactly `OTA_CHANNEL=preview` or
`OTA_CHANNEL=production`; there is no implicit production fallback and no `channel` key in
`eas.json`. **Verify with the variant diff:** `OTA_CHANNEL=production pnpm exec expo config --json` vs
`APP_VARIANT=development pnpm exec expo config --json`
— the production config must show `fr.samuelprak.timecalendar` and the
`timecalendar-samuelprak` Firebase files; the dev config the `.dev` id and the
`timecalendar-dev` files.

## iPhone and iPad contract

All variants support iPhone and iPad in portrait, both landscapes, and resizable windows. The
source contract lives in `app.config.ts`; `app.config.test.ts` proves each resolved variant. Verify
Expo's generated preview targets without leaving native directories behind:

```bash
pnpm run verify:ios-device-contract
```

The command requires `TARGETED_DEVICE_FAMILY=1,2`, iOS 16.4, portrait plus both landscapes, no
effective full-screen requirement, `FirebaseApp.configure()` in generated `AppDelegate.swift`,
Android API 24, and no Android portrait/resize lock.

## Building

Run on the macOS host, one platform per invocation (`--platform all` is unavailable locally):

```bash
OTA_CHANNEL=preview pnpm dlx eas-cli build --profile preview --platform ios     --local --output ./build/preview-ios.ipa
OTA_CHANNEL=preview pnpm dlx eas-cli build --profile preview --platform android --local --output ./build/preview-android.aab
```

Requires `eas login` (managed credentials are downloaded at build time, not stored here), plus
Xcode, fastlane, CocoaPods and the Android SDK/NDK installed on the host.

Install dependencies under the Node version pinned in the repo-root `.nvmrc` (Node 24) and the
`pnpm` version declared in `mobile/package.json` (`packageManager`). Run
`pnpm install --frozen-lockfile` in `mobile/` against the committed `pnpm-lock.yaml`.

The Android `.aab` also builds on a Linux/WSL host with the Android SDK and a JDK (proved with the
2026-09-07 preview, [release document 3](../docs/mobile/releases/03-first-preview.md) §3.8). Three
host-side steps are required there, in order: `nvm use` the `.nvmrc` Node, run
`pnpm install --frozen-lockfile` in `mobile/` so the local fingerprint matches the build copy's,
and give Gradle more JVM memory in `~/.gradle/gradle.properties`
(`org.gradle.jvmargs=-Xmx8g -XX:MaxMetaspaceSize=2g`). Every failed local build still consumes
the remote `autoIncrement`; reset the counter with `eas build:version:set` before retrying.

Local builds carry caveats the CLI won't remind you of:

- **No build caching.** Expo does not support it for local builds.
- **`node` / `fastlane` / `cocoapods` / `ndk` / `image` in `eas.json` are ignored** — the
  host's installed toolchain is what you get. Record its versions with each release.
- **EAS `Secret`-visibility environment variables are not delivered.** Set them in the host
  environment.
- Local builds consume **no EAS build quota**, so the free plan is sufficient.

## Opening a development build on a fresh install

A `development` build keeps no app code. After an install or `pm clear` it opens the dev launcher
(server list), not the app. Point it at Metro:

```bash
pnpm start                                  # in mobile/, port 8081
adb reverse tcp:8081 tcp:8081               # Android emulator or device
adb shell am start -a android.intent.action.VIEW \
  -d "timecalendar-dev://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081" \
  fr.samuelprak.timecalendar.dev
xcrun simctl openurl booted \
  "timecalendar-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
```

On iOS, the first `openurl` shows an "Open in TimeCalendar (Dev)?" prompt and the launcher drops
the URL. Run `openurl` a second time once the launcher is open.

On the Android emulator, the screen stays blank and white for about 35 to 40 seconds after
`Running "main"` appears in logcat. Hermes is interpreting the unoptimized development bundle, and
the root bootstrap gates render nothing until the module graph has loaded. A warm relaunch takes
just as long, so this is not a first-run fault. Wait for the first `ReactNativeJS` line after
`Running "main"`, or for Home in `uiautomator dump`, before deciding that the app is stuck. Take
screenshots with `adb exec-out screencap -p`, since a cached tool frame can still show the blank
screen. On the first launch, the dev menu's welcome sheet also opens over the app. Use a `release`
build (`assembleRelease`, as the E2E lane does) to judge real startup time.

## Submitting

Submit the exact artifact you built and verified. Never rebuild between verification and
upload — a rebuild can resolve different packages or take a new build number, so the approval
no longer refers to it.

```bash
OTA_CHANNEL=preview pnpm dlx eas-cli submit --profile preview --platform ios     --path ./build/preview-ios.ipa --groups "The team"
OTA_CHANNEL=preview pnpm dlx eas-cli submit --profile preview --platform android --path ./build/preview-android.aab
```

`OTA_CHANNEL` is required to submit, not only to build: `eas submit` resolves the Expo config, and
`app.config.ts` rejects an unset channel on a release build. Without it the submit aborts with
`expo/bin/cli config --json exited with non-zero code: 1` before anything is uploaded. The build
profile's `env` does not cover this — it applies to `build`, not `submit`.

`--groups` attaches the upload to internal TestFlight groups (iOS). Internal groups need no Beta App
Review, so the build reaches those testers as soon as Apple finishes processing.

`submit.preview` and `submit.production` in `eas.json` contain **no secrets**. iOS commits the
existing App Store Connect app ID (`ascAppId`); EAS holds the project-scoped App Store Connect API
key used for authentication. Do not put `$EXPO_*` placeholders in `eas.json`: JSON string values
are not shell-expanded. Android `serviceAccountKeyPath` points at
`../ci/keys/eas-android-sa-key.json` (outside git), `track: internal`. A store upload still requires
explicit operator authorization. This configuration does not build, sign, upload, or submit an
artifact.

A production release is submitted to the internal track first, verified on real devices, and
then promoted **within the Play console for that same production-channel artifact**. That is
the only supported promotion — see below.

## Never promote a build across channels

A binary carries its channel from build time. Promoting a `preview` build to a production
track would leave store users receiving internal updates; promoting a future `beta` build to
production would leave them on the beta channel forever. **Play's console offers exactly this
promotion and it must not be used across lanes.** Each lane is built from its own commit, for
its own channel, and submitted to its own track.

## Releases are tags

A release candidate is an **annotated tag on a commit already reachable from `main`**.
`mobile/` keeps no long-lived release branch, and the repository's legacy `production` branch
is not part of the mobile release path.

## Over-the-air updates (`expo-updates`)

- `runtimeVersion: { policy: "fingerprint" }` in `app.config.ts`. An OTA bundle is only
  delivered to a build whose **native runtime fingerprint matches**. Any native-affecting
  change — a new config plugin, a dependency with native code, an SDK bump — changes the
  fingerprint and therefore **requires a fresh native build**; it will not (and must not) ship
  as an OTA. This is the intended safety property, not a bug: if an expected OTA "doesn't
  apply," check whether the change touched native config.
- Updates are served by **self-hosted xprem** `v3.2.8` (ADR 037), published with `eoas@3.2.8`, not `eas update`.
  Release config uses `https://ota.timecalendar.app/manifest` and sends `expo-channel-name`
  (`OTA_CHANNEL`), `expo-app-id` (`e89170b9-5b32-44f0-8f78-33eadb60ec28`) and an empty
  `xprem-branch`. Development disables automatic updates. Publishing, channel administration,
  rollout and rollback are not added here.
- Release config embeds `./codesigning/certs/certificate.pem` with key id `main` and algorithm
  `rsa-v1_5-sha256`. xprem holds the corresponding private key in its encrypted database-key
  store; no private key or signature-disable switch belongs in a build environment or git.
- `extra.eas.projectId` resolves independently from `EAS_PROJECT_ID`, falling back to public EAS
  project ID `3b427ef6-1aae-4175-8217-ea447ee6df6b` for `@samuelprak/timecalendar`. It does not
  select the xprem endpoint.
- Local builds must set `OTA_CHANNEL` explicitly, as shown above. EAS release profiles set the
  same value in `env`, and `eas.json` has no second channel authority.
- `eas build --local` reads the selected profile and stamps its channel into the native updates
  configuration. Inspecting the signed iOS preview artifact must show
  `EXUpdatesRequestHeaders.expo-channel-name = preview` in `Expo.plist`; raw Xcode or Gradle builds
  are not a supported release path and provide no equivalent guarantee.

SDK 56 fingerprints deliberately differ by lane because resolved native `expoConfig` includes the
channel header and backend capability. The T07 result is:

| Platform | `preview`                                  | `production`                               |
| -------- | ------------------------------------------ | ------------------------------------------ |
| iOS      | `1fc4682e04c9d0029f21d38e6ed4cf359c6da8f3` | `b8ba89537f053eef31ca7c77a0ade94109b85e53` |
| Android  | `9ec6cd2ff58e8553743766ff79963abdfb75683e` | `2aa708357e46636cd088a6fdcfaf169a65f5d16b` |

Reproduce with `OTA_CHANNEL=<lane> BACKEND_ENVIRONMENT_CAPABILITY=<lane> node
./node_modules/expo-updates/bin/cli.js runtimeversion:resolve --platform <ios|android> --workflow
managed --debug`. All four differ from the T06 predecessor: iOS `528a496b…` / `bc617dff…` and
Android `ed259cbe…` / `c6eafecd…`. The next preview and production artifacts for
both platforms must therefore be fresh native builds. No `.fingerprintignore` was added or
broadened. This record performs no build or release act.

## Signing

EAS uses its own **managed credentials** — the iOS distribution certificate + provisioning
profile, and the Android upload key. The Android upload key is held and backed up in three
places; Play App Signing is enabled, so Google holds the user-facing app-signing key. We do
**not** reuse the Flutter Fastlane `match` repo — that stays with the Flutter app as a rollback
asset (design D5). Same production bundle id, so EAS targets the existing App Store record and
Play listing (the RN app ships as an update, not a new app).

OTA signing is a separate trust boundary from store signing. The committed xprem certificate is
public verification material; the matching private key never leaves xprem custody.

## Human prerequisites (cannot be automated)

Real builds still require Apple account access and EAS-managed iOS signing setup, EAS remote
version counters initialized from the live store consoles, store submission credentials,
TestFlight/Play internal tester groups, and physical-device verification. The release guide's
[readiness checklist](../docs/mobile/releases/05-readiness-and-gaps.md) owns current status, and
the [(HUMAN: mobile release bootstrap) inbox note](../docs/react-native-migration/inbox/2026-08-26-mobile-release-bootstrap.md)
owns the exact operator actions. No credential or private key belongs in git.
