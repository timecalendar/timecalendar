---
kind: decision
id: D03
status: approved
traces-to: [P01, P02, P05]
---

# D03: Our own plugin adds the watch app

## Context and evidence

The Xcode project is generated. `mobile/modules/schedule-widget/app.plugin.js` already adds a widget extension to it, with tests against a real project file, the order of phases that
avoids Xcode's "Cycle inside" error, and the versions that the App Store compares. A watch app of today is one target of type application, with
`WKApplication`, embedded in the `Watch` folder of the iPhone app, and it contains its own widget extension. The `xcode` package that we use puts every extension in the first target, and its
watch types are the ones of older watches, so its shortcuts cannot be used here.

## Choice

`mobile/watch/app.plugin.js` adds the two targets and writes each link itself: the iPhone app depends on the watch app and copies it to `Watch/`, and the watch app depends on its widget and copies it to `PlugIns/`.
Both use the SDK of the watch, watchOS 10, the family of the watch, their own App Group, and versions equal to the iPhone app. No pod is linked to them. Each has what the App Store asks: an icon for the watch, a privacy manifest, `WKApplication`, `WKCompanionAppBundleIdentifier` and the answer about encryption. The functions that both plugins need are shared, not copied.
The bundle ids are `<bundle id>.watchkitapp` and `<bundle id>.watchkitapp.widget`. `mobile/watch/channels.json` decides if the targets are added.

## Options considered

- **`@bacons/apple-targets`.** It knows both types, and saves about 200 lines. It would own only the watch while our plugin owns the widget, or we would move a widget that works. Its author says that not
  every type is tested.
- **Commit the `ios` folder.** Xcode would do the work. Every update of Expo would then be merged by hand.

## Tradeoffs and consequences

- We keep the code that writes the project file. An archive on a Mac in the CI proves it at each change.
- Builds for the simulator choose a destination, not `-sdk iphonesimulator`, which would force the wrong SDK on the watch target.
- The release tool signs any target named in its `extensions` list, by target and bundle id (`mobile_shared.rb` of `@lyrolab/mobile-shared` 1.4.0). Whether the export of a watch app inside an iPhone app works is proven only by the
  first signed preview build. If it needs a change there, that change is a small release of that package.

## Approval

- D03: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve`; mandate: "auto until the end"; evidence: body sha256 `52e5e442c0cf`
