# schedule-widget

Home Screen and Lock Screen schedule widgets: WidgetKit on iOS, Jetpack Glance on Android.
The app publishes one snapshot (`src/features/widgets`), and these native widgets render it
without JavaScript running. There are no Live Activities.

## How it fits together

- **The snapshot is the contract between processes.** The app computes the next 16 timed,
  non-hidden, not-yet-ended events across 7 days. It reads them through the calendar
  events-source seam, so cancellation, hidden events and calendar visibility apply exactly as on
  Home. The JSON is `version: 1` and holds:
  - instants in epoch milliseconds;
  - the display locale and time zone;
  - an `isExam` flag (from the synced `type`) and the unchecked checklist count per event;
  - a deep-link `path` per event, so a tap opens `<scheme>://<path>`.

  The widgets never read SQLite. Changing the shape means bumping `version`. Both native parsers
  ignore versions they do not know, and the widget then shows its "open TimeCalendar" state.

- **The native side only handles time.** At render it drops ended events and picks the
  current/next class and the day to show. That is how the widget rolls from class to class, and
  from today to the next school day, while the app stays closed. After a week of classes without a
  launch it runs out of events and shows its empty state.
- **The app publishes.** `useWidgetSnapshotSync` is mounted once in the root layout. It waits for
  the first reads, publishes at most once per burst (750 ms debounce), skips content that is
  unchanged, and republishes when the app comes back to the foreground.

### iOS (`ios/` module pod + `widget-ios/` extension sources)

- `ScheduleWidgetModule` writes the JSON to `UserDefaults(suiteName: group.<bundleIdentifier>)`,
  then calls `WidgetCenter.shared.reloadAllTimelines()`.
- `app.plugin.js` does the Xcode-side work:
  - copies `widget-ios/*.swift` and the privacy manifest of the widget into `ios/TimeCalendarWidget/`;
  - writes the extension's `Info.plist` and entitlements. Versions are literals equal to the
    host's, because App Store validation requires a match and `agvtool` bumps both;
  - adds the `TimeCalendarWidget` app-extension target (`<bundleIdentifier>.TimeCalendarWidget`);
  - embeds it through an "Embed Foundation Extensions" phase placed right after Resources, before
    the React Native and CocoaPods script phases. This avoids Xcode's "Cycle inside" error;
  - adds the App Group to both targets.

  Adding the target is idempotent. It is unit-tested against the pristine SDK 58 `project.pbxproj`
  in `plugins/__fixtures__/sdk58/`.

- Supported families: `systemSmall`, `systemMedium`, `systemLarge`, `systemExtraLarge` (iPadOS),
  `accessoryInline`, `accessoryCircular`, `accessoryRectangular`.
  - `systemLarge` shows the focused day's schedule (up to 5–6 timed events with deep links, exam
    badges, and pending-task pills) plus an upcoming exam or next-day footer.
  - `systemExtraLarge` renders a two-column iPad Home Screen dashboard: the focused day on the left,
    and upcoming exams across the 7-day snapshot alongside the next school day on the right (giving
    the full right column to the next school day when no exams are scheduled).
  - The timeline holds an entry at each class start and end, one hour before each start, and at
    each midnight, out to 30 hours. Countdowns use `Text(_:style: .relative)`.
  - `containerBackground(for: .widget)` is used on iOS 17+.
  - Pills are outlined in the tinted and clear rendering modes.
  - Lock Screen titles and rooms are `.privacySensitive()`.

### Android (`android/` module library)

- The Glance widget, its receiver and `appwidget-provider` ship in the library, and Gradle merges
  its manifest. The library uses `glance-appwidget` / `glance-material3` 1.2.0 plus Compose
  Material 3 at the `@expo/ui` version, with the Compose compiler plugin as in
  `compose-semantics`.
- On a snapshot write, the module saves it to `SharedPreferences("timecalendar_widget_snapshot")`.
  It then bumps a revision in each widget's Glance state and calls `updateAll`. Composition reads
  the snapshot and the clock keyed on that revision, so a live Glance session never redraws stale
  values.
- Redraws happen at class boundaries and midnight through an inexact, non-waking
  `AlarmManager.set`. The exact-alarm permission stays blocked. Every `provideGlance` re-arms the
  alarm, so the `APPWIDGET_UPDATE` sent after a reboot or an app update restores it.
  `updatePeriodMillis` is a 4-hour backstop for a lost alarm; each period wakes the device, so it
  stays well above the 30-minute floor. Time, time zone and locale broadcasts also trigger a
  redraw. Because content only changes at those points, Android shows the absolute start time,
  never a minute countdown.
- On Android 12+ the widget picker shows `res/layout/schedule_widget_preview.xml`
  (`previewLayout`): a static, localized (EN/FR) day drawn in the wallpaper palette, instead of
  Glance's loading layout. The picker description is localized in `values` / `values-fr`.
- Color is dynamic on Android 12+, with a seeded rose Material 3 palette below that. Corners are
  26 dp. Below 115 dp of height the widget is a compact "next class" strip; above, it is a list.
- The plugin only writes the variant's URL scheme into `schedule_widget_url_scheme`.

### Reset

A backend environment switch calls `clearSnapshot()` (through `clearWidgetSnapshot` in
`src/features/widgets/data`) after wiping SQLite and before the reload, so no widget keeps
drawing the previous backend's classes. Both platforms then show their "open TimeCalendar"
empty state until the app publishes a snapshot from the new backend.

## Store signing

Both store lanes (`preview` and `production`) in `mobile-release.config.json` ship the iOS widget
extension by declaring `TimeCalendarWidget` (`<bundleIdentifier>.TimeCalendarWidget`) under
`ios.extensions`, which `@lyrolab/mobile-shared` (`>=1.4.0`) wires into Fastlane `match`,
per-target `update_code_signing_settings`, and `export_options.provisioningProfiles`.

- `group.<bundleIdentifier>` is attached to both `<bundleIdentifier>` and
  `<bundleIdentifier>.TimeCalendarWidget` in the Apple Developer portal.
- To regenerate both `match` `appstore` profiles (for example after adding an entitlement or
  extension), run `bundle exec fastlane ios sync_signing channel:preview force:true` from `mobile/`
  with `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_CONTENT` (or `ASC_KEY_PATH`), `MATCH_GIT_URL`, and
  `MATCH_PASSWORD` set.
- Setting `SCHEDULE_WIDGET_IOS=0` remains available as an escape hatch to omit the iOS extension
  target from `app.config.ts`.

## Tests

- `app.plugin.test.ts` covers the plugin: App Group, extension target, embed phase order,
  idempotency, extension plists, Android scheme, library manifest and Gradle.
- `src/features/widgets/data/*.test.ts(x)` cover the builder, publisher and sync hook.
- `android/src/test/.../DayScheduleTest.kt` covers day selection, boundaries, DST and corrupt
  JSON. Run it with `./gradlew :schedule-widget:testDebugUnitTest` after an Android prebuild.
