# Mobile releases & over-the-air updates (`@lyrolab/mobile-shared`)

TimeCalendar's React Native app builds, signs, submits, and ships OTA updates without `expo.dev` or EAS. Native store releases and OTA delivery are driven by [`@lyrolab/mobile-shared`](https://github.com/lyrolab/mobile-shared), Fastlane, and self-hosted `xprem` (`https://ota.timecalendar.app`).

For release readiness and historical checklists, see [`docs/mobile/releases/`](../docs/mobile/releases/README.md).

## Lanes ↔ variants ↔ channels

Three build lanes exist, split along the `APP_VARIANT` identity boundary:

| Lane          | `APP_VARIANT` | `OTA_CHANNEL` | `BACKEND_ENVIRONMENT_CAPABILITY` | Identity / Firebase                         | Artifacts                         | Audience                                             |
| ------------- | ------------- | ------------- | -------------------------------- | ------------------------------------------- | --------------------------------- | ---------------------------------------------------- |
| `development` | `development` | _(disabled)_  | `development`                    | `…timecalendar.dev` / `timecalendar-dev`    | iOS simulator + Android debug APK | Local dev / CI E2E                                   |
| `preview`     | _(unset)_     | `preview`     | `preview`                        | `…timecalendar` / `timecalendar-samuelprak` | store `.ipa` + Android `.aab`     | TestFlight (`The Team`) / Play `internal`            |
| `production`  | _(unset)_     | `production`  | `production`                     | `…timecalendar` / `timecalendar-samuelprak` | store `.ipa` + Android `.aab`     | App Store Connect / Play `internal` → Play promotion |

- Only `development` (and `perf`) set `APP_VARIANT`; `preview` and `production` omit it so they build the real production identity (`fr.samuelprak.timecalendar`) and Firebase project (`timecalendar-samuelprak`).
- `app.config.ts` requires `OTA_CHANNEL=preview` or `OTA_CHANNEL=production` for release builds; an unset or unknown channel fails closed.
- `BACKEND_ENVIRONMENT_CAPABILITY` is independent of identity and OTA channel, failing closed to `production` when unset or malformed. Preview builds explicitly set `BACKEND_ENVIRONMENT_CAPABILITY=preview` so testers can switch between preproduction and production backends.
- Verify the variant diff anytime with:
  ```bash
  OTA_CHANNEL=production BACKEND_ENVIRONMENT_CAPABILITY=production pnpm exec expo config --json
  APP_VARIANT=development BACKEND_ENVIRONMENT_CAPABILITY=development pnpm exec expo config --json
  ```

## Safety contracts

1. **Never promote a build across channels.** A binary bakes in its `OTA_CHANNEL` and `BACKEND_ENVIRONMENT_CAPABILITY` at build time. Never promote a `preview` build to a production track in Play Console or App Store Connect. A `production` Android `.aab` uploads to Play's `internal` track first, is verified on real devices, and only that same `production`-channel artifact is promoted in Play Console. `@lyrolab/mobile-shared` enforces this guard automatically (`release submit` refuses cross-channel manifests).
2. **Exact-artifact verification (no rebuild between verification and upload).** `mobile-shared release build` writes `build/releases/<channel>/release-manifest.json` with each artifact's SHA-256 hash. `mobile-shared release submit` never runs `expo prebuild` or Fastlane build lanes and re-hashes every artifact before upload.
3. **Monotonic store build numbers.** `mobile-shared release build` queries App Store Connect (`latest_testflight_build_number`) and Google Play (`google_play_track_version_codes`) and increments `+1`.
4. **Clean git tree & tag-based releases.** Release candidates are annotated tags on commits reachable from `main`; `mobile/` keeps no long-lived release branch.
5. **iPhone and iPad device contract.** Verify Expo's generated native projects without leaving `ios/` or `android/` behind:
   ```bash
   pnpm run verify:ios-device-contract
   ```
   Requires `TARGETED_DEVICE_FAMILY=1,2`, iOS 16.4, portrait plus both landscapes, resizable iPad windows, `FirebaseApp.configure()` in `AppDelegate.swift`, Android `minSdkVersion=24`, and unlocked Android orientation/resizing.

## Native store releases (GitHub Actions & local parity)

### GitHub Actions (`.github/workflows/mobile-release.yaml`)

Trigger **Mobile release** (`workflow_dispatch`) manually with:

- `profile`: `preview` or `production`
- `platform`: `all`, `ios`, or `android`
- `ref`: optional git ref (annotated tag, branch, or SHA) reachable from `main` (defaults to the dispatched ref, or the artifact run's commit when `artifact_run_id` is set)
- `submit`: defaults to `false` (build-only; stages signed `.ipa`/`.aab` binaries and a portable `release-manifest.json` under `build/releases/<channel>/` and uploads one workflow artifact per platform for 7 days). Submit those exact verified artifacts without rebuilding either:
  - in GitHub Actions by dispatching **Mobile release** again with `submit: true` and `artifact_run_id: <build-run-id>` (matching `profile` and `platform`), or
  - locally per downloaded artifact:
    ```bash
    pnpm exec mobile-shared release submit --channel preview --platform android --manifest /path/to/preview/release-manifest.json
    pnpm exec mobile-shared release submit --channel preview --platform ios --manifest /path/to/preview/release-manifest.json
    ```
  Opt into `submit: true` with no `artifact_run_id` only when approving build + SHA-256 verification + store upload in a single dispatch.
- `artifact_run_id`: optional GitHub Actions run ID from a previous build-only run to download and submit its verified artifacts without rebuilding (requires `submit: true`)
- `ios_runner`: optional macOS runner label or JSON array (defaults to `vars.MOBILE_IOS_RUNNER` or `xcode-27`)
- `fingerprint`: optional native fingerprint label shown in the run name (set automatically by `mobile-ota.yaml` on fingerprint changes)

Android builds run on `ubuntu-latest`; iOS builds run on GitHub-hosted `xcode-27` (macOS 27 / Xcode 27.1+, satisfying App Store Connect SDK requirements) or any configured macOS runner. Temporary keystores, `.p8` keys, SSH deploy keys, and CI keychains are always wiped in `if: always()` steps.

### Automatic preview binaries on native fingerprint changes

When `MOBILE_OTA_AUTO_PREVIEW=true`, every push to `main` touching `mobile/**` (ignoring `*.md`) runs both the preview OTA publish and a fingerprint check for **both iOS and Android** (`preview-binary` in `.github/workflows/mobile-ota.yaml`). If no non-failed, non-cancelled submitted `Mobile release: preview` run already carries a platform's fingerprint hash, it automatically dispatches `mobile-release.yaml` (`profile=preview`, `submit=true`) for the platform(s) that changed (`ios`, `android`, or `all`).

- **TestFlight delivery:** internal group `The Team` uses automatic distribution (`Automatic for Xcode Builds`) in App Store Connect, so `mobile-release.config.json` intentionally omits `testflightGroups` and `waitForProcessing` (App Store Connect rejects explicit group assignment on auto-distributing internal groups).
- **Play Internal delivery:** Android `.aab` builds upload directly to the Google Play `internal` track.
- **Failed builds:** a failed or cancelled build does not count, so the next push to `main` touching `mobile/**` retries it (and if a `platform=all` run succeeded on one platform and failed on the other, only the failed platform is retried).

### Local Mac / Linux commands

The exact same CLI drives local builds and uploads using `mobile-release.config.json` and `fastlane/Fastfile`:

```bash
# 1. Build signed artifacts locally and record SHA-256 in build/releases/<channel>/release-manifest.json
pnpm exec mobile-shared release build --channel preview --platform ios
pnpm exec mobile-shared release build --channel preview --platform android

# 2. Verify the exact artifacts on physical devices

# 3. Upload the exact verified artifacts (never rebuilds)
pnpm exec mobile-shared release submit --channel preview --platform ios
pnpm exec mobile-shared release submit --channel preview --platform android
```

Android release signing and AGP 9 `versionCode` injection are wired into `expo prebuild` by [`./plugins/with-android-release-signing.js`](./plugins/with-android-release-signing.js), reading `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, and `MOBILE_RELEASE_BUILD_NUMBER` (plus the corresponding `android.injected.*` Gradle properties passed by Fastlane). Local dev/E2E builds without a release keystore keep falling back to the debug keystore.

iOS release signing uses Fastlane `match` (read-only in CI) against the private certificates repository referenced by `MATCH_GIT_URL` (never committed in this public repo), with `aps-environment: "production"` set automatically by `app.config.ts` on release builds.

## Over-the-air updates (`expo-updates` + `xprem`)

- `runtimeVersion: { policy: "fingerprint" }` ensures OTA updates only apply to binaries with a matching native runtime fingerprint. Any native dependency/plugin/config change changes the fingerprint and requires a fresh native build.
- Updates are served by self-hosted `xprem` `v3.2.8` at `https://ota.timecalendar.app/manifest` using pinned `eoas@3.2.8` via `@lyrolab/mobile-shared` (`mobile-shared ota publish` / `rollback`), signed with `rsa-v1_5-sha256` (`keyid: "main"`).
- **Preview OTA:** `.github/workflows/mobile-ota.yaml` publishes to the `preview` channel/branch on pushes to `main` touching `mobile/**` (ignoring `*.md`) when the repository variable `MOBILE_OTA_AUTO_PREVIEW` is set to `true`, injecting `OTA_CHANNEL=preview` and `BACKEND_ENVIRONMENT_CAPABILITY=preview`. You can also dispatch **Mobile updates** manually with `channel=preview` and any branch, tag, SHA, or non-fork `#PR` to test unmerged JS changes on a preview binary.
- **Production OTA & rollback:** trigger **Mobile updates** (`workflow_dispatch`) with `channel=production`, `action` (`publish` or `rollback`), optional `ref` (must be on `main`; `publish` defaults to the last successful preview publish), and `rollout` (`1`–`100`, defaulting to `10`).

### Splitting `ota.timecalendar.app` into Preview and Production apps

`app.config.ts` maps each release channel (`preview`, `production`) through `XPREM_CHANNEL_APPS`. Both currently target the original `TimeCalendar` xprem app (`e89170b9-5b32-44f0-8f78-33eadb60ec28` + `./codesigning/certs/certificate.pem`). Once `ota.timecalendar.app` is split into dedicated `TimeCalendar Preview` and `TimeCalendar Production` xprem apps:

1. Save their public signing certificates as `mobile/codesigning/certs/preview.pem` and `mobile/codesigning/certs/production.pem` (already allowlisted in `mobile/.gitignore`).
2. Update `XPREM_CHANNEL_APPS` in `mobile/app.config.ts` with the two app UUIDs and certificate paths.
3. Store each app's scoped xprem API token in `XPREM_TOKEN_PREVIEW` and `XPREM_TOKEN_PRODUCTION`.
4. Cut fresh preview and production native builds so devices embed their respective app UUID and certificate.

## Required GitHub Actions Secrets (`timecalendar/timecalendar`)

Configure these repository secrets in GitHub Settings → Secrets and variables → Actions (never commit secret values or private repository URLs):

| Secret                                                | Workflow(s)           | Purpose                                                                         |
| ----------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------- |
| `XPREM_TOKEN_PREVIEW`                                 | `mobile-ota.yaml`     | xprem CLI token for `preview` OTA publishes                                     |
| `XPREM_TOKEN_PRODUCTION`                              | `mobile-ota.yaml`     | xprem CLI token for `production` OTA publishes and rollbacks                    |
| `ANDROID_KEYSTORE_BASE64`                             | `mobile-release.yaml` | Base64-encoded Android upload keystore (`.jks` / `.keystore`)                   |
| `ANDROID_KEYSTORE_PASSWORD`                           | `mobile-release.yaml` | Android keystore store password                                                 |
| `ANDROID_KEY_ALIAS`                                   | `mobile-release.yaml` | Android upload key alias                                                        |
| `ANDROID_KEY_PASSWORD`                                | `mobile-release.yaml` | Android upload key password                                                     |
| `PLAY_SERVICE_ACCOUNT_JSON`                           | `mobile-release.yaml` | Google Play Developer API service account JSON (raw or base64)                  |
| `MATCH_GIT_URL`                                       | `mobile-release.yaml` | Private git URL for Fastlane `match` certificates/profiles                      |
| `MATCH_DEPLOY_KEY` or `MATCH_GIT_BASIC_AUTHORIZATION` | `mobile-release.yaml` | Read access to the private `match` repo (SSH deploy key or base64 `user:token`) |
| `MATCH_PASSWORD`                                      | `mobile-release.yaml` | Passphrase to decrypt the `match` repository                                    |
| `ASC_KEY_ID`                                          | `mobile-release.yaml` | App Store Connect API Key ID                                                    |
| `ASC_ISSUER_ID`                                       | `mobile-release.yaml` | App Store Connect API Issuer ID                                                 |
| `ASC_KEY_CONTENT`                                     | `mobile-release.yaml` | App Store Connect `.p8` private key (raw PEM or base64)                         |

Repository variables:

- `MOBILE_OTA_AUTO_PREVIEW` — set to `true` to enable automatic preview OTA publishes and fingerprint-triggered TestFlight / Play Internal builds on pushes to `main` touching `mobile/**`.
- `MOBILE_IOS_RUNNER` — optional override for the default `xcode-27` iOS runner (for example, `'["self-hosted", "mac-mini-build"]'`).

## Opening a development build on a fresh install

A `development` build keeps no app code. After an install or `pm clear` it opens the dev launcher (server list), not the app. Point it at Metro:

```bash
pnpm start                                  # in mobile/, port 8081
adb reverse tcp:8081 tcp:8081               # Android emulator or device
adb shell am start -a android.intent.action.VIEW \
  -d "timecalendar-dev://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081" \
  fr.samuelprak.timecalendar.dev
xcrun simctl openurl booted \
  "timecalendar-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
```

On iOS, the first `openurl` shows an "Open in TimeCalendar (Dev)?" prompt and the launcher drops the URL. Run `openurl` a second time once the launcher is open.
