# 5 — Readiness and gaps

Snapshot of **2026-12-10**. It replaces the 2026-08-26 snapshot, kept in [§5.6](#56-history-the-2026-08-26-preview-bootstrap)
for the record. Since then the release path moved off EAS: native builds, signing and submission
run through [`@lyrolab/mobile-shared`](../../../mobile/RELEASES.md) and Fastlane in GitHub Actions,
and OTA updates are served by self-hosted `xprem`. Where documents 1–4 still describe EAS
commands, [`mobile/RELEASES.md`](../../../mobile/RELEASES.md) is the current procedure.

## 5.1 Current facts

| Area                            | Status on 2026-12-10                     | Evidence / consequence                                                                                                                                                                                                                                                      |
| ------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v4 store identity               | **Ready**                                | iOS and Android use `fr.samuelprak.timecalendar` outside the development variant; the v4 binary updates the Flutter listing in place                                                                                                                                        |
| User-facing version             | **Ready in source**                      | `4.0.0`; `mobile-shared release build` reads the latest TestFlight build number and Play version code and increments them, so no counter needs syncing by hand                                                                                                              |
| Toolchain                       | **Current**                              | One root pnpm 12 workspace with the global virtual store (#583); Expo SDK 58 / React Native 0.88; Oxlint + Oxfmt replace ESLint + Prettier (#580); TypeScript 7 typecheck in `mobile/` and `web/` (#565)                                                                    |
| Release automation              | **Live in GitHub Actions**               | `mobile-release.yaml`: build-only or build + submit, exact-artifact SHA-256 manifest, no cross-channel promotion. Android on `ubuntu-latest`, iOS on the free GitHub-hosted `xcode-27` runner (#586, #587)                                                                  |
| iOS preview (TestFlight)        | **Proved live**                          | The first automated `preview` run on 2026-12-10 built on `xcode-27`, uploaded to App Store Connect and reached internal group **The Team** by automatic distribution                                                                                                        |
| Android preview (Play internal) | **Retry in flight**                      | The same run's Android job failed in Setup Android SDK, fixed by `setup-android@v4` (#587); the automatic retry was running at the time of this snapshot. Check the latest **Mobile release: preview** run before relying on it                                             |
| Automatic preview binaries      | **On**                                   | With `MOBILE_OTA_AUTO_PREVIEW=true`, a push to `main` that changes a native fingerprint dispatches a submitted preview build for the platform(s) that changed; failed builds are retried by the next push                                                                   |
| iOS signing                     | **Fastlane match, read-only in CI**      | Certificates and profiles from the private match repository (URL and keys in GitHub secrets only); `aps-environment: production` on release builds                                                                                                                          |
| Android signing                 | **Settled**                              | Play App Signing holds the app-signing key; the held upload key (alias `upload`) signs release `.aab`s from the `ANDROID_KEYSTORE_*` secrets. No upload-key reset, see §5.5                                                                                                 |
| OTA updates                     | **Preview automated, production manual** | `mobile-ota.yaml` publishes `preview` on pushes to `main` and can publish any non-fork PR to preview (#586); production publish and rollback are `workflow_dispatch` with a rollout percentage. Both channels still share one `xprem` app and signing certificate, see §5.3 |
| Store compliance kit            | **Ready, screenshots pending**           | [`mobile/store/`](../../../mobile/store/README.md): App Store and Play listings (EN + FR), review notes, App Privacy and Data safety answers checked against the privacy manifest, ratings, Play icon and feature graphic, screenshot capture and framing scripts           |
| Public pages                    | **Ready**                                | `/privacy-policy` and `/privacy-policy/en`, `/support` and `/support/en` on timecalendar.app; `store.test.ts` fails if a listing links a route `web/` does not serve                                                                                                        |
| Flutter → RN parity             | **~95 %, GO**                            | G7 parity audit: the four parity bugs it found are fixed in #584. Phase 08 (AI assistant) is confirmed **not** a v4 blocker                                                                                                                                                 |
| Calendar paging gate            | **Still applies**                        | A build carrying the native Calendar pager needs the exact-revision [device evidence](./06-calendar-paging-gate.md) and the owner's verdict before production                                                                                                               |

## 5.2 What changed since the 2026-08-26 snapshot

- **EAS is out of the release path.** Builds no longer run with `eas build --local` on the macOS host
  and the Windows PC: GitHub Actions builds both platforms, and `mobile-shared release submit` uploads
  the exact artifacts it hashed. The EAS project and EAS-managed credentials of §5.6 are history.
- **The build hosts are free GitHub-hosted runners.** `xcode-27` satisfies App Store Connect's SDK
  requirement; `MOBILE_IOS_RUNNER` can point at a self-hosted Mac if that changes.
- **Previews build themselves.** A native fingerprint change on `main` produces a TestFlight and a
  Play internal build without anyone dispatching it.
- **The store text is written and tested.** Listings, review notes, privacy answers and ratings live
  in `mobile/store/`, with the Play graphics and a one-command screenshot pipeline.
- **The support page exists.** The App Store Support URL is `/support` (FR) and `/support/en` (EN),
  no longer the privacy policy's Contact section.

## 5.3 Remaining human cutover checklist

Each item is an owner or operator act; none needs a code change unless it says so.

1. **Store screenshots.** Once the UI waves on the calendar and the tabs land, capture iPhone 6.9",
   iPad 13" and Android phone shots in English and French and frame them in one command
   (`mobile/store/README.md` → Graphics and screenshots). `store.test.ts` then checks their sizes.
2. **Split the OTA apps.** Create `TimeCalendar Preview` and `TimeCalendar Production` apps on
   `ota.timecalendar.app`, commit their public certificates, point `XPREM_CHANNEL_APPS` at them and
   store `XPREM_TOKEN_PREVIEW` / `XPREM_TOKEN_PRODUCTION` ([`mobile/RELEASES.md`](../../../mobile/RELEASES.md)
   → Splitting). This is a code change and needs fresh preview and production binaries, which is free
   before the first public release.
3. **Upgrade test on physical devices.** Install the live Flutter **3.1.0** from the stores on one
   iPhone and one Android phone, add representative data (several calendars, personal events,
   hidden events, checklists, notification settings), then update to the **4.0.0** production
   candidate from TestFlight / Play internal and confirm everything carried over.
4. **EU trader status.** Choose the Digital Services Act trader status in App Store Connect
   (Business) and Play Console (Developer account). A trader publishes an address, phone and email
   on EU listings (`mobile/store/ratings-and-compliance.md`).
5. **Play internal tester list.** Create or confirm the internal testers' list on Play Console and
   attach it to the internal track, so preview builds reach people. TestFlight's **The Team** is
   already done.
6. **Recovery inventory.** Record the App Store Connect API key, the match repository, the Play
   service account (email and project, never its JSON) and the xprem tokens in the password manager,
   with a recovery owner.
7. **Paste the store kit.** Enter `mobile/store/` into App Store Connect and Play Console and upload
   the Play icon, feature graphic and framed screenshots.

## 5.4 Gates before public v4

- [x] Phase 10 parity: G7 audit GO, parity fixes merged (#584).
- [x] Store metadata, privacy declarations, review notes and support links are current for v4.
- [ ] Store screenshots captured and framed for v4 (§5.3 item 1).
- [ ] A real v3 → v4 upgrade succeeds on iOS and Android with representative data (§5.3 item 3).
- [ ] The production-channel candidate is rehearsed internally and is the exact artifact promoted
      (`release submit` enforces the exact artifact and refuses cross-channel manifests).
- [ ] Crashlytics, Analytics and migration-success observability verified on a release build.
- [ ] OTA production signing, rollout and rollback rehearsed on the split production app (§5.3 item 2).
- [ ] The Flutter fallback can still be built and signed, or is retired explicitly after v4 is stable.
- [ ] The rollout record names percentages, watch periods, stop thresholds and the operator
      ([document 4](./04-production-cutover.md) §4.5).

## 5.5 Android signing is settled

Both halves of the chain are accounted for: Play App Signing is enabled so Google holds the
user-facing app-signing key, and the owner holds the upload key, backed up in three places. The
upload key now signs release builds in GitHub Actions from repository secrets, and Play accepted
version code 138 signed with it on 2026-09-07. **No upload-key reset is required**, and requesting
one would invalidate working backups for nothing.

## 5.6 History: the 2026-08-26 preview bootstrap

The first previews were built by hand with EAS before the move to `@lyrolab/mobile-shared`.
What they proved still holds; how they were built does not.

- iOS build 142 reached TestFlight's **The Team** ([document 3](./03-first-preview.md) §3.6).
- Android version code 138, signed with the held upload key, reached the Play internal track on
  2026-09-07 (§3.7, §3.8). The public Play app-signing fingerprint was recorded then, and the
  upload certificate matched Play's expected one.
- A least-privilege Play service account with testing-track rights was created for submissions.
- The App Store Connect app is `1479613630`, a public identifier and not a credential.
