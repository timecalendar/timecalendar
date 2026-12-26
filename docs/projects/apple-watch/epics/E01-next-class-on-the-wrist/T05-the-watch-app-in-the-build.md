---
kind: ticket
id: T05
epic: E01
status: planned
traces-to: [P05, D03]
depends-on: []
size: L
confidence: medium
---

# T05: The iPhone app can contain a watch app

## Outcome

With the switch on, the generated iPhone project contains a watch app and its widget, and the archive has the shape that the App Store accepts. With it off, nothing changes.

## Scope

- `mobile/watch/app.plugin.js`, the two targets with a first empty screen and an empty widget, the icon, the privacy manifests, the App Groups, and the versions.
- `mobile/watch/channels.json`, read through `OTA_CHANNEL`, both channels off. `WATCH_APP=1` for a build of the CI only.
- The hash of `mobile/watch` in the native version of iOS when the switch is on.
- The functions that `mobile/modules/schedule-widget/app.plugin.js` exports, used as they are. If one that is needed is not exported, a small pull request exports it first, alone: that file is in the native version of both platforms, also with the switch off.
- The scripts of today learn to skip the watch app. The simulator build of `ci-mobile-e2e.yml` chooses a destination, and an input of a manual run turns the switch on.
- A CI job on a hosted Mac, on the runner of the releases, started only by changes of these files, that makes an archive without signing and reads it.
- The same script reads the signed file that a release run keeps: its parts, their profiles, their entitlements and their App Groups. It is tried on a file of today, which has two parts.

## Definition of done

- With the switch off, the project and the native versions of iOS and Android are the ones of `main`, checked in a test.
- With it on, the native version of iOS changes, and changes again when a Swift file changes. The one of Android changes too, because Expo hashes the whole configuration and every plugin file for both platforms. The test says so.
- A test fails when `channels.json` and `mobile-release.config.json` disagree.

## Acceptance and verification

- The archive has the watch app in `Watch/` and its widget in `PlugIns/` of the watch app, with their identifiers, equal versions after `agvtool`, entitlements, icon and manifests, and no React code.
- The watch app starts in the simulator of the smallest and the largest watch, and on the oldest watchOS that the hosted Mac can run. That version is written in the pull request.
- The iPhone journeys pass on a build with the switch on.

## Product QA

QA: deferred-to-epic E01. It is off in every build that a student gets. J5 exercises it.

## Likely work sites and reading

- `mobile/modules/schedule-widget/app.plugin.js` and its test, `mobile/app.config.ts`, `mobile/runtime-version.test.ts`, `mobile/scripts/assert-ios-device-contract.mjs`, `.github/workflows/ci-mobile-e2e.yml`
- [D03](../../decisions/D03-our-own-plugin.md)

## Size and confidence drivers

The project file is unforgiving, and each try needs a hosted Mac. The plugin of the widget shows the way.
