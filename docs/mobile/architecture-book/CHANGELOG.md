## 2026-12-11 — Notion / Cron calendar palette and OKLCH event appearance

- Added semantic calendar surface tokens (`calendarCanvas`, `calendarChrome`, `calendarGridLine`,
  `calendarTodayColumn`, `calendarDate`, `calendarWeekday`) in `src/theme/tokens.ts` and verified
  all new contrast pairings in `src/theme/contrast.ts` ([theming.md](./theming.md),
  [calendar.md](./calendar.md)).
- Replaced sRGB white-lift tile compositing in `resolveEventAppearance` with an OKLCH
  chroma-preserving editorial palette that adds `secondaryForeground` (hue-tinted metadata ink,
  ≥ 4.5:1 / ≥ 7:1) and `border` (1px non-layout inner stroke overlay on calendar tiles, all-day
  bars and `EventSurface`, with continuation edges left open; replaced under increased contrast by
  the foreground `outline` — 2px on timed tiles and `EventSurface`, 1px on all-day bars), while
  enforcing `DARK_SURFACE_SEPARATION` (1.35 vs `#0B0C0F`) and
  `LIGHT_SURFACE_SEPARATION` (1.15 vs `#F2F2F7`) (ADR [076](./decisions/076-event-surface.md) →
  Update, [accessibility.md](./accessibility.md)).

## 2026-12-11 — Type-aware Oxlint on server/ and web/

- `server/` and `web/` lint with `oxlint-tsgolint` (ADR
  [081](./decisions/081-oxlint-oxfmt.md) → Update). `mobile/` is unchanged.

## 2026-12-11 — Android E2E retries a cold-start Maestro driver loss once

- Android CI runs `run_e2e.sh --startup-attempts 2`: a Maestro 2.8.0 gRPC driver that dies on
  `deviceInfo` before the flow opens (no per-flow command record) is the startup-only shape ADR
  [038](./decisions/038-isolate-maestro-flow-lifecycles.md) already classifies as retryable, and
  one fresh Maestro process clears it. Classification is unchanged; assertion and application
  failures stay terminal. Local runs still attempt once; iOS CI keeps four.

## 2026-12-11 — Native UX wave 5B: export guide, QR scanner, school/provider/group pickers

- The export guide is one screen with a `PagerView`: `[pageIndex]` is the entry page only, Next
  (pinned in a bottom footer above page dots) and a forward swipe visit pages in place with a
  selection haptic; Finish plays a success haptic. The in-body Back buttons are gone (guide page
  and blocking error); the native header Back is the way out ([navigation.md](./navigation.md)).
- Guide images reserve their catalogue aspect ratio behind a skeleton and open the new root
  `/export-guide-image` full-screen modal (`modalRoute`, `SheetHeader` xmark, iOS pinch-to-zoom).
- Provider selection and the school picker sit on the grouped surface with `Stack.SearchBar` and a
  pull-to-refresh (selection haptic); providers fall back to the `Thumbnail` monogram instead of an
  "image unavailable" subtitle. The school picker closes a presented flow with an `xmark` and
  pins "I can't find my school" above the list.
- The QR scanner dims the feed around a rounded viewfinder cutout, adds a glass torch toggle and
  replaces the sticky error box with an auto-dismissing glass pill (warning haptic); permission
  states use `StatusView`. `qr-action-button.tsx` is deleted (raw-button allowlist entry removed).
- The dormant group picker expands branches inline (indented rows in one section) and confirms
  from a prominent header checkmark.

## 2026-12-11 — Native UX wave 5A: onboarding funnel

- The onboarding Stack applies `pageRoute()`; School and export-guide Providers take the iOS large
  title. Welcome moves Skip into a title-less native bar, keeps one footer height on every page,
  drops the entrance fade and the tinted illustration card, and ticks a selection haptic per snap
  ([features.md](./features.md)).
- Connect drops its in-body Back and opens the intranet in a `primaryStrong` page sheet; Manual
  import is a grouped list of two navigation rows.
- Institution name, Programme and iCal URL are top-placed grouped forms with autofocus and a live
  Return key ([theming.md](./theming.md)); Programme's Skip moves under Continue. iCal URL imports
  in place (no full-screen progress), with an inline server error and haptics.
- The import result is a terminal confirmation with a large outcome symbol and a success / warning
  haptic.

## 2026-12-11 — Native UX wave 4B: notifications, settings sub-screens, utility routes

- `NativeListNumericEditor` on iOS puts Cancel (`xmark`) and a prominent Done in the sheet bar
  through `SheetHeader` and drops the in-form title and button rows; an optional `range` adds a
  SwiftUI `Stepper`. Saving a custom days-ahead value returns to Notification Settings
  (`dismissTo`) with a success haptic.
- Notification Settings merges Frequency and Days ahead into one Delivery section, hidden while
  the subscription switch is off; the subscription footer reads "Saving…" while the sync is
  pending; choices and the switch tick a selection haptic.
- `NativeListHeader` is native text (SwiftUI text styles / Material 3 typography); only the icon
  is hosted. `compose-semantics` gains a `heading` flag ([accessibility.md](./accessibility.md),
  [runtime.md](./runtime.md)).
- `NativeListRow` takes an optional `accessory` on action rows: `external` (`arrow.up.forward` /
  `open_in_new`) or `edit` (`pencil` / `edit`). About uses it on links and groups its rows into two
  sections; the calendar Name row uses `edit`.
- Appearance names each preference once (no section title repeating a row label); Language pops
  back on a change; Timezone shows "City · UTC±hh:mm" and opens the chooser from a value row
  without a push chevron.
- Developer is one section; the iOS environment picker is an `ActionSheetIOS` sheet (current
  environment marked and disabled) with an action-sheet destructive confirmation.
- The gallery index searches stories (`Stack.SearchBar`); stories render on the theme canvas
  below the transparent header. The environment recovery gate owns a `StatusBar` and a readable
  lane; Dev Import shows a header, `StatusView` states and a Go back action on failure.

## 2026-12-10 — Native UX wave 4A: feedback sheet, What's New, timezone chooser, route presets

- Feedback is a compose sheet (`sheetRoute` large / Android modal): `SheetHeader` Cancel with a
  discard prompt and a prominent Send, inset-grouped fields, a success haptic + dismiss instead of
  the blocking alert; offline / 5xx failures keep the draft and show the retry notice
  ([features.md](./features.md)).
- The changelog sheet becomes an editorial "What's New" page with one pinned Continue and no
  header Close; the history drops its icon tiles and badges the current release. The gate is
  unchanged.
- The timezone chooser groups Current/Recent above All Time Zones, ticks a selection haptic,
  gains an Android `×` Close and pads by the bottom inset.
- Root routes take their options from `route-presets.ts` only (`pageRoute()` as the Stack default,
  `sheetRoute` for every sheet). `headerTintColor` stays `text` on iOS 26, since an unset tint
  falls back to the brand `primary` ([navigation.md](./navigation.md)).

## 2026-12-10 — Native UX wave 3C: calendar chrome, agenda pane, event chooser

- The conflict chooser is a bottom sheet ("Overlapping events", grabber, Close, inset-grouped rows
  with an accent bar, title and time · location, selection haptic) instead of a gray dialog of raw
  accessibility labels ([calendar.md](./calendar.md)).
- The calendar header leaves its iOS bar background to the system (Liquid Glass); Android keeps
  the themed opaque bar. The view menu trigger drops the gray pill and rotated-border chevron for
  a label + native chevron glyph; the menu groups View / Zoom / Refresh as inline sections with SF
  Symbols. The `calendar-view` testID and the "Agenda" item stay (Maestro unchanged).
- Calendar statuses (no calendars, all hidden, empty period) render through `StatusView`.
- Agenda loads more days on `onEndReached` (once per window end) and gives each row a native
  long-press menu: Open details, Edit / Delete (personal) or Hide (synced), mirrored as
  accessibility actions. `EventSurface` gains optional `onLongPress` / accessibility actions.
- The Jest `MenuView` mock flattens `subactions` so tests press grouped leaves directly.

## 2026-12-10 — Native UX wave 3B: personal events, hidden events and Activity lists

- Personal events split into Upcoming and Past sections with search, one-date subtitles and
  Edit/Delete by swipe, iOS long-press menu and accessibility actions; the empty state is a
  symbol `StatusView` with an "Add personal event" action ([features.md](./features.md)).
- Hidden events lose the inline Un-hide button: swipe / long-press / accessibility un-hide with an
  `UndoBanner`, "Un-hide all" in the header menu, search, and an `eye.slash` empty symbol.
- Activity pins its group headers, filters by kind from a header menu, searches, strikes through
  cancelled titles and ticks a selection haptic on pull-to-refresh.
- `HeaderToolbar` menus take an optional trigger `icon` and per-action `checked`; `ListRow` takes
  `struck`; Material glyphs gain `edit`, `event`, `history`, `visibility`, `visibility_off`.

## 2026-12-10 — Native UX wave 3A: Home tab under a native Stack

- Home moves to `src/app/(tabs)/(home)/` with its own Stack: an iOS large title that collapses on
  scroll and a compact M3 top app bar; the URL stays `/` and the tab trigger is `(home)`
  ([navigation.md](./navigation.md)).
- The hand-drawn brand header and the in-content glass "+" are gone: iOS adds through a
  `useHeaderActions` bar item, Android keeps its FAB (ADR 075 create idiom; resolves deferral
  5.9, [theming.md](./theming.md)).
- Home sits on `RootPage surface="grouped" scrollsUnderHeader` with an automatic content inset;
  the hardcoded iOS `paddingBottom: 112` is gone; pull-to-refresh ticks a selection haptic.
- Up next snaps card by card; "See all" and the next-day card gain pressed states and an iOS
  chevron; Up next cards and all-day items gain a long-press menu (open, edit/hide, share);
  `EventSurface` takes an optional `onLongPress`; times follow the device 12/24-hour clock
  ([features.md](./features.md)).
- The jest `MenuView` mock honours `shouldOpenOnLongPress` (no button role, opens on long press).

## 2026-12-10 — Personal-event editor: native modal, inset-grouped form

- The personal-event form opens with `sheetRoute({ detent: "large", android: "modal" })` under a
  `SheetHeader` (Cancel, title, Save disabled on an empty title, a spinner while saving); the
  sticky Save/Delete bar is gone (`personal-event-actions.tsx` deleted) and Delete is the last,
  destructive row of an existing event ([features.md](./features.md) → `personal-events`).
- A dirty form cannot be swiped away; Cancel and Android Back ask before discarding
  (`useDiscardChangesGuard`).
- New events start on the next half hour; moving the start keeps the duration
  (`form/defaults.ts`).
- `DateTimeField` grouped on Android takes `formatDate` / `formatTime` and draws independent date
  and time pills; `ColorSwatchField` takes `variant` and draws 32 pt swatches with a check, a
  tinted ring and a selection haptic.
- Maestro `02-personal-event.yaml` saves through `helpers/save-personal-event.yaml` (iOS by the
  "Save" label, Android by the Compose tag).

## 2026-12-10 — Native UX wave 2B: event details and checklist

- Event details move to the inset-grouped surface with a keyboard-aware scroll, an unboxed hero,
  details / description cards and a synced-only "Updated …" footnote; the header becomes a
  `HeaderToolbar` with Edit and a `•••` menu (Share, Delete Event, direct hide/unhide — the
  three-button hide alert is gone) ([calendar.md](./calendar.md), [features.md](./features.md)).
- The checklist becomes a grouped card of swipe-to-delete rows with circular checks and a row
  `MenuView` for Move up / Move down / Delete, replacing the inline ↑ ↓ × buttons; the same
  commands are accessibility actions on each note.
- New Android header glyphs (`share`, `delete`, `edit`, `visibility`) and in-app Material glyphs
  for the checklist and details rows.

## 2026-12-10 — Root pnpm 12 workspace with the global virtual store

- `mobile/` joins one root pnpm workspace with `web`, `server`, `openapi/javascript` and
  `openapi/scripts`: one `pnpm-lock.yaml`, `virtualStoreType: global`, and the former
  `mobile/pnpm-workspace.yaml` settings moved to the root `pnpm-workspace.yaml`
  ([runtime.md](./runtime.md) → Project placement, ADR
  [082](./decisions/082-root-pnpm-workspace.md)).
- `packageExtensions` declares `promise` for `@react-native-firebase/crashlytics`, which the global
  store otherwise leaves unresolvable for Metro.
- CI mobile jobs install from the root lockfile with `--filter mobile`; the playtest treats a
  root `pnpm-lock.yaml` / `pnpm-workspace.yaml` change as a dependency change.

## 2026-12-10 — Maestro audit after the G3 wave, G3 minor/medium polish

- Maestro: the three journeys still match `main` (every `id:` and label resolves; each enters by
  deep link, so the first-launch onboarding gate never presents over them). `testing.md` and
  `mobile/e2e/README.md` no longer cite the pruned `maestro-selectors.test.ts`.
- Event details: location and description are `selectable`; a failed live read ends the loading
  state as not-found. Deleting a personal event purges its `checklist_items` in one transaction
  ([storage.md](./storage.md) → Tables).
- Activity: a `cursor-reset` triggers one newest-page refresh per visit; end-reached does not
  re-fire while the older page is failing; a negative freshness age (clock moved back) refreshes;
  a DTO missing a NOT NULL field is skipped, not inserted.
- Timezone: under "system", any runtime-supported device zone is the display zone, catalogued or
  not; Europe/Paris backstops only a missing or rejected zone.
- Accessibility: Home events always hint "View event details" (`home.event.hint.edit` removed);
  the school row hint describes the import it starts.
- Connect and manual import scroll; a blank `schoolName` reads as a personal calendar.
- The legacy-migration report runtime stops its 60 s timer once the outbox owes nothing and no
  run is in progress; a foreground that finds work restarts it.

## 2026-12-10 — Oxlint + Oxfmt replace ESLint + Prettier

- `mobile/oxlint.config.mts` replaces `eslint.config.js`: the same blocks as ordered overrides
  (last match wins, as in flat config), the `eslint-config-expo` baseline rule by rule, and the
  repo-local rules as a JS plugin ([lint-format.md](./lint-format.md) → Toolchain, ADR
  [081](./decisions/081-oxlint-oxfmt.md)).
- `eslint-plugin-boundaries` is replaced by `local/feature-boundaries` (B-1, B-2, B-3, B-7 by
  path, no resolver); core `no-restricted-syntax` by `local/no-restricted-syntax`.
- `mobile/oxfmt.config.mts` replaces `.prettierrc` with the same options; Oxfmt's `sortImports`
  replaces `simple-import-sort`. Orval and the time-zone catalog generator format through Oxfmt.
- `pnpm run lint:check` (`--deny-warnings`), `format:check` and `test:lint-rules` (Oxlint's
  `RuleTester` under `node:test`) gate `mobile-static`. `eslint-l11.contract.test.ts` is now
  `lint-l11.contract.test.ts` and lints through Oxlint ([testing.md](./testing.md)).

## 2026-12-10 — Native splash fade, Android edge-to-edge, Settings tile tones (Native UX W1A)

- Splash: the JS overlay is gone. `SplashScreen` renders nothing; once the bootstrap gates settle
  it calls `setOptions({ duration: 250, fade: true })` (or `{ duration: 0, fade: false }` under
  reduced motion or a failed read) and `hideAsync()`. The `splash.status.loading` key is removed.
- Android edge-to-edge: `useBottomSystemInset` (`compose-host.tsx`) adds the gesture-bar inset to
  the `NativeList` `LazyColumn` bottom padding and the `FloatingAction` offset. `@expo/ui` has no
  `navigationBarsPadding` modifier. The text-entry dialog uses `SeededComposeHost` and turns off
  hardware Back while `pending`.
- iOS Settings tiles: `NativeIcon.tone` selects an `IconTileTones` color (`src/theme/icon-tiles.ts`);
  untoned tiles stay brand. Row count badges use `CountBadgeColors` (destructive token + AA
  on-color) in place of literal red/white. Android ignores tones.
- Settings hub: About and Send Feedback share one `appSupport` section.
## 2026-12-10 — Native design foundation: grouped surfaces, sheet headers, route presets (W1B)

- `RootPage surface="grouped"` paints the iOS grouped canvas (`backgroundGrouped`) and turns
  `ListRow` / `ListCell` cards white (`surfaceGrouped`, #1C1C1E in dark); `plain` stays the
  default. New AA pairs in `contrast.ts` ([theming.md](./theming.md) → Lists, ADR
  [080](./decisions/080-native-design-foundation.md)).
- Grouped cards are continuous: 24pt iOS 26 squircle (10pt before), 28dp on Android, inset
  dividers on both platforms (`outlineVariant` on Android). `ListRowSeparator` draws on Android.
- `ErrorNotice` is a red `errorSurface` wash with a warning glyph and `onErrorSurface` text.
  `GlassSurface` falls back to an opaque raised surface off iOS 26 and under Reduce Transparency.
- Native tabs: Home uses `sf="house" md="home"`; iOS gets only the selected `tintColor` so the
  Liquid Glass bar keeps its vibrancy.
- New: `pageRoute` / `sheetRoute` / `modalRoute`, `SheetHeader`, `HeaderToolbar`,
  `useHeaderActions` `prominent`, `ListCell`, `variant="grouped"` on `TextField` /
  `DateTimeField`, `SwipeableRow`, `UndoBanner`, `haptics.impactLight` / `impactMedium` /
  `error`. `KeyboardSafeActionLayout` takes no `actions` for a header-saved editor.
## 2026-12-10 — Calendar pager tests and docs follow the UI-thread pan

- [calendar.md](./calendar.md) describes the horizontal pager as the UI-thread `Gesture.Pan` over
  five recycled slots (#573): activation and failure offsets, the fling and commit thresholds,
  chained swipes, and generation adoption on a page-space change.
- The windowed-ScrollView helpers (`PAGE_WINDOW_RADIUS`, `PAGE_REBASE_MARGIN`, `planPageRebase`
  and the rest of the page-window API) are deleted; `data/page-window.ts` keeps only
  `MOUNTED_PAGE_RADIUS`.
- The `pager-driver` test support drives `owned-calendar-pager-pan` with Gesture Handler's Jest
  utilities and can hold springs in flight (`holdPagerSprings`).

## 2026-12-10 — Sharded mobile Jest CI, TypeScript 7 typecheck, local test guardrails

- `ci-mobile.yml` runs every Jest suite under UTC in 2 coverage shards. The shards run with the
  coverage threshold off; `test-mobile-coverage` merges their
  `coverage-final.json` and applies `jest.config.js`'s `coverageThreshold` through Jest's own
  threshold logic (`scripts/check-shard-coverage.js`) ([testing.md](./testing.md) → CI topology).
- The three non-UTC zones run only the time-sensitive suites (`scripts/timezone-tests.js`: the
  date-bearing features plus any suite whose source touches dates or zones), one zone after the
  other in a single `test-mobile-timezones` job (`pnpm run test:timezones`)
  ([testing.md](./testing.md) → Time zones).
- `pnpm run typecheck` runs TypeScript 7 (`typescript7`, `npm:typescript@7.0.2`), like `server/`
  and `web/`; `typescript` 6 stays for the editor, Expo and typescript-eslint
  ([runtime.md](./runtime.md)).
- Outside CI, `jest.config.js` caps Jest at 2 workers. `mobile/AGENTS.md` → Local testing rules:
  explicit `.test.ts(x)` paths with `--runInBand` locally, the full suite in CI.

## 2026-12-10 — FCM token errors reject; the theme override reaches native (G3 audit)

- `getFcmToken` now rejects on a `getToken` error instead of returning `null`; `null` means only
  "registration not ready". The sync runtime retries both on its bounded backoff and again when
  the network returns ([firebase.md](./firebase.md)).
- The C1 color-scheme seam also syncs the Settings override to `Appearance.setColorScheme` and the
  `expo-system-ui` root background, and `DateTimeField` passes `themeVariant`
  ([theming.md](./theming.md)).

## 2026-12-10 — Event uid routing, event checklists, personal and hidden events, Home clock (G3)

- Event uids are encoded in routes: `eventRoute`, `personalEventFormRoute` and `eventUidFromParam`
  carry any RFC 5545 UID through Expo Router intact. The `%`-free `~XX` form replaces plain
  `encodeURIComponent`, which Expo Router's double decode corrupted for UIDs that hold `%XX`
  (`a%2Fb`) or `..`. Notification taps and Activity rows use them
  too, and a notification uid must be a non-blank string
  ([navigation.md](./navigation.md) → Event uids travel through routes encoded).
- Event details scrolls with `KeyboardAwareScrollView` from react-native-keyboard-controller and
  `keyboardShouldPersistTaps="handled"`, so checklist controls work while the keyboard is open.
  A checklist auto-focus fires once and is then cleared.
- The personal-event form mounts its editor only in create mode or once the event resolves.
  `useEventToEdit` returns `idle | loading | found | not-found | error`.
- Hiding by uid or by name applies only to synced events. Personal events are never hidden
  (`isHiddenByUser`).
- Home reads `useCalendarClock`, so "today" updates as soon as the app returns to the foreground.

## 2026-12-10 — Onboarding, import and QR fixes from the pre-v4.0 audit (G3)

- First launch: `FirstLaunchOnboardingGate` (tabs layout) pushes `/onboarding` on a fresh install
  once `user_calendars` has loaded, unless the new backend-bound `onboarding.firstLaunchHandled`
  flag, the migration suppression, or a Phase-09 run still retrying (`isLegacyMigrationPending`) is set ([storage.md](./storage.md)). Leaving the onboarding
  Stack sets the flag. Home shows an "Import my timetable" callout whenever no calendar is held.
  `isOnboardingComplete` (derived from the dormant school selection) is removed.
- Import result: QR and iCal imports `replace` the journey with `/calendar-import-result`, which
  disables the iOS swipe-back and maps Android Back to its finish action.
- Export guide: leaving a guide page mid-resolution dispatches `cancel-resolution`, and Connect's
  `complete-connect` resets `resolving`/`blocked` to `draft`, so re-entering the guide reloads.
  Page-view telemetry and accessibility focus fire once per focused page.
- Calendar URLs: one normalizer (`normalizeCalendarUrl`) for QR and manual entry: case-insensitive
  `http(s)`/`webcal(s)`, `webcal(s)` posted as `https`, no internal whitespace or control
  characters, and a non-empty host.
- QR scanner: the camera permission is re-read on focus and on return to the foreground; the
  preview is `active` only while focused and the app is active; the overlay is a sibling of
  `CameraView`; permission buttons are single-flight.
- School picker keeps "I can't find my school" under search results.
- Production guards: `dev-import` and `onboarding/groups` leave for Home outside the development
  variant (`useLeaveToHome`) instead of rendering.

## 2026-12-10 — iOS pods link as dynamic frameworks (RNFB 27 SPM)

- `expo-build-properties` `ios.useFrameworks` moves from `"static"` to `"dynamic"`.
  `@react-native-firebase` 27.2 resolves Firebase through SPM only and fails `pod install` with
  "SPM + static linkage is not supported" under static pod linkage, so `main` no longer installed
  pods on iOS ([firebase.md](./firebase.md), [runtime.md](./runtime.md)).
- The escape for a pod that breaks is now `ios.forceStaticLinking` for that non-Firebase pod; the
  RNFB pods never go there. `app.config.test.ts` pins `useFrameworks: "dynamic"` for the
  development, preview and production configs.

## 2026-12-10 — Overnight timed events split per day; all-day lane projected on Day/Week pages

- Timed events crossing display-zone midnight are no longer dropped: under 24 hours they split into
  one timeline tile per day (`source:uid:day` keys, `continuesBefore`/`continuesAfter`); 24 hours or
  more go to the all-day lane. Offset-transition intervals are drawn on the wall clock, never as an
  empty or backwards tile ([calendar.md](./calendar.md)).
- The calendar window reader reads date-only rows by civil day and every `PageColumnV1` carries an
  `allDayTiles` lane (data only; the renderer strip lands separately).

## 2026-12-10 — Agenda window and civil days, shared calendar status, Week accessibility fixes

- Agenda groups date-only events by civil `[startDay, endDay)` and projects multi-day events onto
  each covered day; it reads `[focus − 7, focus + 45)` days with "Show earlier days" / "Show more
  days", opens on the focus day, marks today and month changes, and keys rows `source:uid`
  ([calendar.md](./calendar.md)).
- One status banner above Day, Week and Agenda (offline, sync error, no calendar, all hidden) plus a
  Refresh command in the view menu ([calendar.md](./calendar.md)).
- Week: the adjustable control is no longer trapped by a failed page and no longer pulls focus
  back to a remembered event; the header strip is `box-none`; committed headings unregister via a
  ref cleanup; the header height and day numeral are bounded for large text and split screen.
- `calendar-focus-observer`: VoiceOver-gated shared iOS observer, non-throwing Android child
  insertion, AGP `lint {}` block, version 1.0.0 on both platforms, TS fallback view.

## 2026-12-10 — Keyboard avoidance moves to `react-native-keyboard-controller`

- `react-native-keyboard-controller` 1.22.7 joins the native deps; `<KeyboardProvider>` wraps the
  root layout inside `GestureHandlerRootView` ([runtime.md](./runtime.md) → Native deps).
- `KeyboardSafeActionLayout` is one code path on iOS and Android: the library's
  `KeyboardAvoidingView` (`behavior="padding"`, `automaticOffset`) wraps the scroll body and the
  sibling action region. The iOS `keyboardVerticalOffset` measurement and the Android
  `keyboardDidShow` + `measureInWindow` + status-bar padding are gone, and so is the
  `<testID>-window-owner` wrapper: the root `testID` now carries `onLayout`.
- React Native's `KeyboardAvoidingView` is banned by `no-restricted-imports`. Jest loads the
  library mock suite-wide (`jest/setup-keyboard-controller.ts`).

## 2026-12-10 — Calendar sync robustness, DST geometry, read-path indexes

- Sync commits through `commitSync`: rows are deduplicated by `uid` (two calendars sharing an iCal
  UID no longer abort the sync with `SQLITE_CONSTRAINT_PRIMARYKEY`), restricted to calendars that
  still exist inside the transaction, and malformed DTO dates are skipped per row and recorded
  once. Renames are one batched transaction; a fresh pass requested during the queued fresh pass
  queues another one; an offline launch retries on foreground with a 5-minute cooldown
  ([calendar.md](./calendar.md)).
- Timeline tiles and overlap packing use the wall clock (fall-back DST day fixed); wall-clock
  minutes come from `Intl` in the display zone, and day/week starts handle midnight DST gaps
  ([calendar.md](./calendar.md)).
- Migration `0006` adds `calendar_events_range_idx`, `personal_events_range_idx` and
  `checklist_items_event_uid_idx`; checklist progress reads chunk at 500 UIDs; the window store
  bumps revisions only on real content changes and exposes `calendarsRevision`
  ([storage.md](./storage.md)).

## 2026-12-10 — Calendar tiles at true height; pinch, resize and placement safety nets

- One `CalendarTile` replaces the static and live tiles: a single surface laid out at its true
  height from its UI-thread style, never a scaled layer, with the same text inset on every page.
  Settling on a page adds only its target ([calendar.md](./calendar.md)).
- Tile text: 1.25× Dynamic Type cap, height-derived `numberOfLines`, tail ellipsis, no Android font
  padding, `MIN_TILE_WIDTH` colour-only slivers, pressed-state dimming.
- Resize measurements within 0.5pt are equal; insets arriving mid-drag no longer re-anchor.
  The pinch's `onFinalize` and committed resizes always ungate vertical callbacks; a late
  settlement no longer resets a held second pinch.
- A scroll stop no longer re-renders `CalendarScreen` or re-sends iOS `contentOffset`.
- The pager reveals itself after its last initial-placement retry instead of staying at `opacity: 0`.

## 2026-12-10 — Parallel mobile CI and path-scoped build CI

- `ci-mobile.yml` splits the sequential `test-mobile` job into `mobile-static` (contracts,
  React Doctor, gen-drift, tsc, lint, React Compiler) and `test-mobile` (Jest under UTC with
  coverage), parallel with `test-mobile-timezones`; both Jest jobs restore a Jest transform cache
  saved from `main`, and a newer branch push cancels the running check
  ([testing.md](./testing.md) → CI topology).
- `ci-build-deploy.yml` gains a `scope` job: server image + tests, web image and the Helm chart run
  only when their inputs changed; the disclosure scan and repository checks still run on every
  push ([testing.md](./testing.md) → Workflow split).
- `ci-timezones.contract.test.ts` checks the Test step alone, so steps after it (the cache save)
  do not break the contract.

## 2026-12-10 — `compose-semantics` builds against `@expo/ui` 58

- `@expo/ui` 58 passes modifier configs as `Map<String, Dynamic>`. `compose-semantics` now depends
  on `react-android` (for `Dynamic`) and `ui-android` 1.12.1 (Expo UI's Compose version), and reads
  `contentDescription` / `role` only when they are strings ([runtime.md](./runtime.md)).

## 2026-12-10 — Native runtime polish: shared OTA controller, root error boundary, query managers, haptics, Android/iOS template plugins

- `OtaUpdateRuntime` now drives `createForegroundUpdateController` from
  `@lyrolab/mobile-shared/runtime`: it checks on every foreground return, not only at launch, and
  a notification tap defers a queued reload to the next boundary (`src/updates/reload-guard.ts`).
  A failed reload is re-queued for the next boundary instead of dropped ([eas.md](./eas.md)).
  Jest maps the ESM-only `runtime` entry and adds the package to the jest-expo transform
  allowlist (`mobile/jest.config.js`).
- The root layout exports Expo Router's `ErrorBoundary` (`src/components/root-error-boundary.tsx`):
  the error is recorded as `root/error-boundary` and a bilingual `StatusView` screen offers Retry.
- `<StatusBar>` is mounted in the root layout with the style derived from the resolved scheme, not
  `"auto"` (which reads the device scheme and ignores the Settings theme override).
- TanStack Query's `onlineManager` / `focusManager` are bound to `expo-network` and `AppState`
  ([data.md](./data.md) → Query runtime).
- `expo-haptics` behind `haptics` in `@/design`: success on a valid QR scan and on saving or
  deleting a personal event, selection on a checklist toggle, warning on confirming a calendar
  delete. Failures are dropped ([runtime.md](./runtime.md)).
- Four config plugins in `mobile/plugins/` and `predictiveBackGestureEnabled: true`
  ([runtime.md](./runtime.md) → Native deps & permission config).

## 2026-12-10 — Native Apple and Google store compliance

- iOS privacy manifest, FR/EN `InfoPlist.strings`, `CFBundleLocalizations`, the strict Android
  permission blocklist, Flutter-parity notification icon/tint plus a native `schedule_changes`
  channel, `FULL` native debug symbols, a dark launch screen and `.fingerprintignore`
  ([eas.md](./eas.md) → Store compliance contract). Firebase advertising collection is off in
  `mobile/firebase.json`. The device contract asserts all of it on a real prebuild.

## 2026-12-10 — Notification permission: no cold prompt, recovery when refused

- `@/firebase` adds `getNotificationPermissionStatus()` (never prompts) and
  `requestNotificationPermission()` now resolves the resulting status; Android 13+ requests
  `POST_NOTIFICATIONS` through `PermissionsAndroid` because RNFB's `requestPermission` is a no-op
  on Android ([firebase.md](./firebase.md)).
- The notification root owner no longer prompts at launch: the automatic prompt happens at most
  once, only with at least one calendar and subscription intent on; the sync runtime starts once
  the permission is settled ([features.md](./features.md)).
- New environment-independent `notifications.permissionRequested` record ([storage.md](./storage.md)).
- Notification settings show a "Device permission" section with "Open Settings" when the system
  refused, and an "Allow notifications" row while undecided ([features.md](./features.md)).

## 2026-11-29 — Self-hosted mobile OTA and native store releases via `@lyrolab/mobile-shared`

- Dropped `expo.dev` / EAS (`mobile/eas.json`, `mobile/EAS.md`, `extra.eas.projectId`) in favor of `@lyrolab/mobile-shared` + Fastlane (`mobile/mobile-release.config.json`, `mobile/fastlane/`, `mobile/plugins/with-android-release-signing.js`) and GitHub Actions workflows (`.github/workflows/mobile-ota.yaml`, `.github/workflows/mobile-release.yaml`).
- Operator commands and secret setup moved from `mobile/EAS.md` to [`mobile/RELEASES.md`](../../../mobile/RELEASES.md) ([eas.md](./eas.md), [`.claude/rules/mobile.md`](../../../.claude/rules/mobile.md)).
- Automatic push-to-`main` preview OTA in `.github/workflows/mobile-ota.yaml` is gated behind `vars.MOBILE_OTA_AUTO_PREVIEW == 'true'` until `XPREM_TOKEN_PREVIEW` is configured and the preview release gate is open.

## 2026-10-27 — School picker, group picker, provider selection and guide page on the design system

- `Thumbnail` is the primitive for list-leading images: a `logoSurface` chip with a hairline ring,
  a scheme-aware source, a `primarySoft` monogram fallback that retries when the URL changes, and
  the `ThumbnailSize` token (40 / 56) ([theming.md](./theming.md) → Thumbnails,
  ADR [079](./decisions/079-thumbnail.md)).
- `ListRow` takes `expanded` for disclosure rows: a down or up chevron, the `expanded`
  accessibility state, and no `selected` or `trailing` beside it ([theming.md](./theming.md) →
  Lists, [accessibility.md](./accessibility.md)).
- `PageIntro` takes a required caption and no title ([theming.md](./theming.md)).
- A shown export-guide page puts its title in the native header and focuses a progress caption
  named "<page title>, Page n of N"; provider selection has no in-content heading
  ([features.md](./features.md), [accessibility.md](./accessibility.md)).
- Export-guide images load from the dev, preprod and production public buckets, compiled into
  `EXPORT_GUIDE_ASSET_ORIGINS` ([features.md](./features.md) → `export-guides`).
- The school picker leads with `Thumbnail`; the group picker renders one `ListSection` per tree
  level with `selected` leaves, `expanded` branches and a filled `Button` Confirm
  ([features.md](./features.md)).
- The group picker leaves the raw-button allowlist (ceiling 4) and the school logo leaves the
  style-literal allowlist (`typographyLiteral` ceiling 5). Slice 5.5 appends eleven route and UI
  files to the migrated-screen contract and raises `MIGRATED_FILE_FLOOR` to 44
  ([lint-format.md](./lint-format.md) → Migrated screens).

## 2026-10-27 — Activity and the changelog on the design system

- `ListSectionHeader` is `ListSection`'s title as an export for virtualized lists' section
  headers, with an optional `detail` line; with a detail it is one heading element named by the
  caller's label or "title, detail" ([theming.md](./theming.md) → Lists,
  [accessibility.md](./accessibility.md)).
- Activity's first load is a `screen` loading `StatusView` and its older-page footer an `inline`
  one; its group headers are `ListSectionHeader`s ([theming.md](./theming.md) → Status,
  [features.md](./features.md)).
- The changelog history and sheet render a `ListSection` per release with a static `ListRow` per
  item and its leading icon ([features.md](./features.md)).
- `activity-screen.tsx` leaves the ad-hoc-status allowlist (`AD_HOC_STATUS_ALLOWLIST_CEILING` 1)
  and `changelog-content.tsx` the style-literal allowlist (`typographyLiteral` 6,
  `spacingLiteral` 5) ([lint-format.md](./lint-format.md) → Status, Style literals).
- The Activity and changelog routes and screens (ten files) join the migrated-screen contract
  under slice 5.4, `MIGRATED_FILE_FLOOR` 33 ([lint-format.md](./lint-format.md) → Migrated
  screens).

## 2026-10-26 — Personal events and hidden events on the design system

- `ColorSwatchField` is the field-family primitive for choosing one color from a palette:
  `FieldChrome` label and error, `MinTouchTarget` circles with no hit slop, a selected ring,
  platform press feedback and roles, caller-supplied names ([theming.md](./theming.md) → Fields,
  ADR [078](./decisions/078-color-swatch-field.md), [accessibility.md](./accessibility.md)).
- `local/no-raw-radio-group` makes a hand-built `radiogroup` or `radio` role in feature or route
  code a lint error, including through a conditional, a logical expression or a type assertion,
  with no allowlist ([lint-format.md](./lint-format.md) → Radio groups).
- The personal-events list adds through the create idiom: an iOS header "+" and an Android
  `FloatingAction` with `Layout.fabClearance` under the list
  ([theming.md](./theming.md) → Header and floating actions, [features.md](./features.md)).
- The personal-event editor passes `KeyboardSafeActionLayout` no layout style; Save and Delete
  sit stacked in the shared action rhythm ([theming.md](./theming.md), [features.md](./features.md)).
- At accessibility text sizes a static `ListRow`'s accessory stacks under the text, as the value
  and check do, and stays its own focus stop outside the text element
  ([theming.md](./theming.md) → Lists, [accessibility.md](./accessibility.md)).
- Each `ColorSwatchField` swatch speaks the field error through its hint (`fieldErrorHint`)
  ([accessibility.md](./accessibility.md)).
- Hidden events, the personal-events list and the personal-event form compose only `@/design`
  and `@/components/chrome`, and sit on no lint allowlist. Slice 5.3 appends their ten route and
  UI files to the migrated-screen contract and raises `MIGRATED_FILE_FLOOR` to 23
  ([lint-format.md](./lint-format.md) → Migrated screens).

## 2026-10-26 — Onboarding welcome, connect and manual import on the design system

- The welcome page body uses the `secondary` tone, the page indicator reserves `MinTouchTarget`,
  and the entrance fade and indicator transition take `Motion.base` and `Motion.fast`
  ([features.md](./features.md) → `onboarding/index`).
- The welcome Skip bar is at least `MinTouchTarget + Spacing.three` tall (60 pt iOS, 64 dp Android)
  and grows with Skip at large text sizes instead of clipping it.
- Migrated Phase 5 screens are listed in a grow-only contract test that fails on any audit drift
  pattern, including `themeColor`, legacy `ThemedText` type aliases and hand-rolled 44/48 touch
  targets; slice 5.1 seeds it with the welcome, connect and manual-import files and their shared `step-styles.ts`, and sets its `MIGRATED_FILE_FLOOR` to 13
  ([lint-format.md](./lint-format.md) → Migrated screens, ADR
  [077](./decisions/077-visual-style-lint-ratchet.md)). No ratchet allowlist or ceiling changes.

## 2026-10-26 — Form screens on the design system

- `KeyboardSafeActionLayout` owns the form rhythm: scroll-content gap and top padding, and the
  action region's gap and vertical padding, with caller styles last
  ([theming.md](./theming.md) → Native-chrome wrapper seam, ADR
  [054](./decisions/054-shared-root-page-semantics.md)).
- A centred form is `contentPlacement="center"`, whose type rejects `scrollsUnderHeader`, so a
  viewport-filling form never scrolls under the bar ([navigation.md](./navigation.md)).
- Institution name, Programme, iCal URL and Feedback compose only `@/design` and sit on no lint
  allowlist; Feedback's sending status is `tone="secondary"` ([features.md](./features.md)).

## 2026-10-26 — Design-system import bans

- Features reach the native chrome seam only through the `@/components/chrome` barrel, and the app
  shell (`app-tabs`) is imported only by routes and `src/components/`: `restrictedImports` flags
  `banChromeDeepImports` and `banAppShellImports`, pinned per file class by the design
  import-policy test, with no allowlist ([lint-format.md](./lint-format.md) → Design layer, ADR
  [077](./decisions/077-visual-style-lint-ratchet.md)).
- `local/no-raw-primitive` reports React Native `Text` and `Modal` in `src/features/*/ui/**`, with
  a per-file, per-primitive allowlist of one entry (the calendar header title, 5.10) pinned by an
  exact ceiling test; `TextInput`, `ActivityIndicator`, `Button` and the touchables stay with their
  existing gates ([lint-format.md](./lint-format.md) → Raw primitives, ADR
  [077](./decisions/077-visual-style-lint-ratchet.md)).
- L9 bans `SymbolView`, `unstable_getMaterialSymbolSourceAsync` and every `expo-symbols/*` sub-path
  outside the `Icon` primitive and the native chrome seam ([lint-format.md](./lint-format.md) → L9,
  ADR [077](./decisions/077-visual-style-lint-ratchet.md)).

## 2026-10-26 — Visual-style lint ratchet

- `local/no-style-literals` reports color, typography, legacy-shadow, spacing and radius literals
  in styles across hand-written `src/**`, the calendar renderer and `.ts` style helpers included;
  theme, swatch presets, fixtures and tests are exempt, chrome for typography only
  ([lint-format.md](./lint-format.md) → Style literals, ADR
  [077](./decisions/077-visual-style-lint-ratchet.md)).
- Not-yet-migrated files sit on `style-literal-allowlist.js` with only the categories they still
  violate turned off, pinned by an exact per-category ceiling test; every migration slice deletes its
  files from the allowlist in the same PR ([lint-format.md](./lint-format.md) → Style literals).
- `src/design/**` and chrome are clean: the `ErrorMessage` title is the `sectionTitle` ramp step,
  and the iOS list icon tile and native list header icon use the `ListGeometry` tokens
  `leadingIconTileRadius`, `headerIcon` and `headerIconRadius` ([theming.md](./theming.md) → Token
  layer).

## 2026-10-26 — Event surface

- `EventSurface` and `EventSurfaceText` live in `src/design/event-surface/`: the event's resolved
  tint, a clipped 3-unit accent stripe, `Radii.medium`, no shadow and a 2-unit outline under
  increased contrast. An event tile's stripe is the one colored leading rail theming allows
  ([theming.md](./theming.md) → Event tiles, ADR [076](./decisions/076-event-surface.md)).
- `resolveEventAppearance` and `EventFallbackColor` live in `src/theme/event-appearance.ts`, and
  `useIncreasedContrast` in `src/hooks/`, shared by the calendar presenters and `EventSurface`
  ([theming.md](./theming.md), [calendar.md](./calendar.md)).
- An event tile is one button with a required label, foreground text at 4.5:1 proven per palette
  color and over an sRGB grid, and type-required line caps
  ([accessibility.md](./accessibility.md) → Event tiles, [testing.md](./testing.md)).
- `local/no-raw-event-color` reports per-side border colors and `resolveEventAppearance` calls
  outside the design, theme and renderer layers, with its allowlist at ceiling 1; the raw-button
  allowlist ceiling is 5 ([lint-format.md](./lint-format.md) → Event colors, Buttons).
- Home upcoming cards, all-day items, today-timeline tiles and agenda tiles are `EventSurface`;
  the checklist pill on a tile is `Badge` tone `onEventSurface` ([features.md](./features.md)).

## 2026-10-26 — Header and floating actions

- `useHeaderActions` and `FloatingAction` live in `src/components/chrome/`: native bar button
  items on iOS, Material 3 top-app-bar icon and text buttons on Android, one Compose M3 FAB, all
  in one `SeededComposeHost`, with `Layout.fabClearance` as the one FAB clearance and `NativeIcon`
  (`native-icons.ts`) as the chrome icon pair ([theming.md](./theming.md) → Header and floating
  actions, ADR [075](./decisions/075-header-and-floating-actions.md)).
- Screens declare header actions through `useHeaderActions` and set no header item themselves
  ([navigation.md](./navigation.md)). A declared side with no action returns its key as
  `undefined` to clear the merged option; an undeclared side returns no key.
- A header action requires `accessibilityLabel`; Android text actions are one line with the full
  name (label, then hint) in semantics ([accessibility.md](./accessibility.md) → Header and
  floating actions).
- `local/no-ad-hoc-header-action` reports hand-built header slots and navigation-bar
  `Stack.Toolbar`s, with its allowlist at ceiling 1, and the raw-button allowlist ceiling is 9
  ([lint-format.md](./lint-format.md) → Header actions, Buttons).
- Maestro selects native iOS bar items by accessibility label; flow 02 taps "Add an event"
  ([testing.md](./testing.md) → E2E).
- Calendar, Home, event details, the changelog sheet, Programme, user calendars, the school picker
  and the timezone chooser use the hook and the FAB ([features.md](./features.md)).

## 2026-10-26 — CI iOS simulator runs without apsd

- The native E2E iOS job runs `mobile/e2e/quiesce-ios-simulator.sh` after `xcrun simctl boot` and
  before `xcrun simctl install`, disabling and booting out `user/foreground/com.apple.apsd`;
  `test_ci_mobile_e2e.sh` pins the call and its order with mutations
  ([testing.md](./testing.md) → E2E).
- The script fails the step while `com.apple.apsd` is still listed and when `launchctl disable` or
  `launchctl list` fails; `test_quiesce_ios_simulator.sh` proves it against a fake `xcrun` on every
  pull request ([testing.md](./testing.md) → E2E).

## 2026-10-26 — Badge and ColorDot

- `Badge` and `ColorDot` live in `src/design/badge/` and `src/design/color-dot/`: a closed tone
  and size table for short labels, and a decorative circular marker for event and calendar colors
  with an optional surface-token ring ([theming.md](./theming.md) → Badges and color dots, ADR
  [074](./decisions/074-badge-and-color-dot.md)).
- `onPrimarySoft` is the label role on the `primarySoft` brand wash, and a contrast pair can name
  the opaque surface a translucent background sits on (`over`), composited before the ratio is
  checked; `ColorDotSize` is a token ([theming.md](./theming.md) → Token layer, Contrast).
- A badge requires `accessibilityLabel: string | null` (a name or hidden), wraps to two lines
  without clipping, and a color dot is always decorative
  ([accessibility.md](./accessibility.md) → Badges and dots).
- `local/no-raw-event-color` reports a raw `.color` style fill outside the design layer, with its
  allowlist at ceiling 1 ([lint-format.md](./lint-format.md) → Event colors).
- The About header caption, the inline checklist progress pill, the personal-events list dot and
  the Home welcome dots render through `Badge` and `ColorDot` ([features.md](./features.md)).

## 2026-10-26 — List row family and Android row semantics

- On Android every `NativeListRow` is one TalkBack node with a content description (name, value,
  badge, hint) and, on navigation and action rows, the button role, through the `timecalendarSemantics`
  modifier from the local module `modules/compose-semantics` ([theming.md](./theming.md) →
  Native-chrome wrapper seam, [runtime.md](./runtime.md), ADR
  [073](./decisions/073-list-row-family.md)).
- On iOS a `NativeListRow` badge is part of the row's accessibility label (name, then badge).
- `ListRow`, `ListSection`, `ListRowSeparator` and `Separator` live in `src/design/list/`, with
  `ListGeometry` in `@/theme` as the one source of list geometry for them and `native-list.tsx`,
  and `useListPalette` in `@/components/chrome` for the seeded Android surface
  ([theming.md](./theming.md) → Lists).
- A `ListRow` value sits `ListGeometry.<platform>.trailingGap` (iOS 8pt, Android 16dp) before
  the selection check or the iOS chevron ([theming.md](./theming.md) → Lists).
- The list accessibility contract: one element per activatable row with a composed name, value,
  hint and derived state, static rows with an accessory stop, header section titles
  ([accessibility.md](./accessibility.md) → Lists). The Expo UI mock derives a role only from real
  semantics ([testing.md](./testing.md)).
- `local/no-ad-hoc-separator` bans hand-drawn hairline separators outside `src/design/` (ceiling
  1), and the raw-button allowlist ceiling is 13 ([lint-format.md](./lint-format.md) → Lists,
  Buttons).
- The timezone chooser, school picker, hidden events, Activity, personal events and export-guide
  provider selection render `ListRow` ([features.md](./features.md)).

## 2026-10-26 — NativeList seam

- The native grouped list seam is `NativeList*` in `src/components/chrome/native-list*`:
  `NativeList` (host), `NativeListSection`, `NativeListRow`, `NativeListSwitchRow`,
  `NativeListChoiceRow`, `NativeListRadioDialog`, `NativeListAlert`, `NativeListFloatingAction`,
  `NativeListHeader`, `NativeListNumericEditor` and `NativeListIcon`, with no aliases
  ([theming.md](./theming.md) → Native-chrome wrapper seam, ADR
  [072](./decisions/072-native-list-seam.md)).
- About and the environment row render `NativeListRow` and `NativeListSection` directly; Settings
  exports no row adapter.
- The gallery ids are `native-list--*` and `native-list-numeric-editor--*`, the fixture testIDs
  `gallery-native-list-*` and the copy keys `gallery.nativeList.*`.
- `local/no-retired-list-names` gates the retired seam names, the deleted adapters, the retired
  strings and file names across `src/`, tests included ([lint-format.md](./lint-format.md) →
  Native list names).

## 2026-10-26 — iOS DateTimeField alignment and name

- On iOS the chrome `DateTimePicker` takes the opt-in props `alignment="leading"` and
  `accessibilityLabel`, which render the composed `Host` + SwiftUI `DatePicker`
  (`chrome/date-time-picker-ios.tsx`) with a leading frame and a hidden title; Android strips them
  ([theming.md](./theming.md) → Fields and chrome, `date-time-picker.test.tsx`).
- The iOS `DateTimeField` passes both, so its pills start under the label and the picker's SwiftUI
  container is named by the label; the inner UIKit picker keeps its system name
  ([accessibility.md](./accessibility.md), `date-time-field.test.tsx`).

## 2026-10-26 — Honest E2E lane, SwiftUI identifiers, picker events

- The native E2E workflow runs Android and iOS on every scheduled day and every manual dispatch;
  no job or step is skipped, so a run's conclusion is the lane's state. `test_ci_mobile_e2e.sh`
  rejects job conditions, step conditions other than `if: failure()`, `continue-on-error` and
  change-detection outputs ([testing.md](./testing.md), ADR
  [071](./decisions/071-native-e2e-runs-every-scheduled-day.md); ADR 055 superseded in part).
- L12: no accessibility identifier on a SwiftUI container (`local/no-swiftui-container-identifier`);
  the suite-wide SwiftUI container mocks throw on one ([lint-format.md](./lint-format.md),
  [theming.md](./theming.md) → Identifiers).
- The iOS text-entry dialog puts `ids.dialog` on its title text, so cancel, submit and the field
  keep their own ids (`native-text-entry-dialog.test.tsx`).
- The chrome `DateTimePicker` event describes the Date it reports on Android, and the suite-wide
  Android date mock confirms 5 January with a Compose-shaped event (`date-time-picker.test.tsx`,
  `date-time-picker.gallery.test.tsx`, [testing.md](./testing.md)).
- L11 covers the default, namespace and re-export forms, the `fp` barrel, the
  `getTimezoneOffset` sub-path exports and dynamic `import()` of `date-fns-tz`, pinned through the
  real config by `eslint-l11.contract.test.ts`
  ([lint-format.md](./lint-format.md)).
- `helpers/confirm-ios-deep-link.yaml` taps "Open" until the iOS "Open in …?" prompt is gone
  (up to five times): a tap that lands while the prompt animates in is dropped
  (`maestro-selectors.test.ts`).

## 2026-10-26 — TextField

- `TextField` (`@/design`) is the one text field: a required visible `label`, optional `helper`,
  `error`, `hint`, `disabled` and `multiline`, a `ref` to the native input, keyboard and autofill
  props passed through, visual props out of the type, and a layout-only `style` merged last
  ([theming.md](./theming.md) → Fields, ADR [070](./decisions/070-text-field.md)).
- iOS draws a rounded filled field with a hairline `outline` border and the system clear button
  while editing; Android draws a Material 3 outlined field whose 2dp `primary` focus border does
  not move the text. Input text is the platform body step with no fixed height; multiline is at
  least four lines at the current text size.
- The field owns its error: `FieldError` below the box, and the input hint is error, helper, own
  hint. The helper is hidden from assistive technology. Disabled dims the label, box and helper;
  the error stays at full opacity. `fieldErrorHint` lives in
  `src/design/field/` and is not on the `@/design` barrel
  ([accessibility.md](./accessibility.md) → Fields).
- `DateTimeField` is a design primitive in `src/design/field/`: the caller passes the label, the
  instant, the display zone, a `formatValue` function and `onChange`; it imports no feature and no
  translation key, and its Android name is "label, value". `useUses24HourClock` lives in
  `src/hooks/`.
- Onboarding institution name and programme, Feedback, the iCal URL and the personal-event form
  use `TextField` and `DateTimeField`; every Maestro selector stays on the native input.
- `local/no-raw-text-input` reports a value import of `TextInput` from `react-native` outside
  `src/design/` and tests; `raw-text-input-allowlist.js` holds the checklist row editor (slice
  5.8), ceiling 1 ([lint-format.md](./lint-format.md) → Fields). The raw-button ceiling is 14.
- Gallery fixtures `text-field` and `date-time-field`; `text-field.tsx`, `date-time-field.tsx` and
  `field-error-hint.ts` carry 90% per-file coverage tiers ([testing.md](./testing.md)).

## 2026-10-26 — StatusView

- `StatusView` (`@/design`) is the one loading, empty and error state: `kind` `loading`, `empty`
  or `error`, `presentation` `screen`, `section` or `inline`, a discriminated prop union, a
  layout-only `style` ([theming.md](./theming.md) → Status, ADR
  [069](./decisions/069-status-view.md)). `EmptyState`, `ErrorState`, `ErrorTextAction` and
  `ErrorAction` do not exist; `ErrorNotice`'s action is a `StatusAction` drawn as a `text`
  `Button`.
- `screen` scrolls once its text outgrows the viewport and is never nested in a list or scroll
  view. Artwork is not rendered at accessibility text sizes.
- Titles are headings, loading is a `progressbar` with `busy`, the error title has no `alert`
  role. `useErrorAnnouncement` takes a `key`: `StatusView` announces once per appearance and per
  `announcementKey ?? kind` ([accessibility.md](./accessibility.md) → Accessible async status).
- Field errors fold into the input's `accessibilityHint` through `fieldErrorHint`; `FieldError`
  has no `nativeID`, and `aria-describedby` is a restricted-syntax error as a JSX attribute or an
  object key.
- The Android polite live region sits on the loading `progressbar` or the title and caption group,
  not on the actions. The environment runtime gate's recovery progress is a `section` loading
  `StatusView`.
- `local/no-ad-hoc-status` reports `react-native` `ActivityIndicator` imports and a
  `ListEmptyComponent` that is not `StatusView`; two files sit in
  `ad-hoc-status-allowlist.js` under a ceiling of 2. The raw-button ceiling is 15
  ([lint-format.md](./lint-format.md) → Status).
- `status-view.tsx` and `field-error-hint.ts` have 90% coverage keys; `use-error-announcement.ts`
  has its own test ([testing.md](./testing.md)).
- Gallery: `status-view` (11 stories) replaces `empty-state`; `error-surfaces` keeps `notice`,
  `notice-compact`, `field-error`, `long-strings` ([features.md](./features.md) → Design system
  gallery). School selection, export guides, calendar sources, event details and the timezone
  chooser render their status UI through `StatusView`.

## 2026-10-26 — Design layer barrel and ButtonRow

- Design primitives live in family folders under `src/design/` (`text/`, `icon/`, `button/`,
  `status/`, `layout/`) and are imported from the `@/design` barrel, which exports primitives and
  their types only. The gallery runtime is the developer-only `@/design/gallery` entry.
  `src/components/` holds the app shell and the chrome seam; `useErrorAnnouncement` is in
  `src/hooks/` ([architecture.md](./architecture.md) → Structure, ADR
  [068](./decisions/068-design-layer-barrel-and-gallery-entry.md); ADRs
  [064](./decisions/064-in-house-component-gallery.md),
  [065](./decisions/065-icon-text-scaling.md) and [067](./decisions/067-button-family.md) name
  the paths).
- Layering `@/theme` ← `@/hooks` ← `@/components/chrome` ← `@/design` ← features: chrome and
  design primitives import design leaves by path, never the barrel ([theming.md](./theming.md) →
  Lint boundary).
- Lint: `@/design/gallery` is banned outside the developer feature, fixtures and
  `src/design/gallery/`; the `@/design` barrel is banned in design primitives and chrome runtime
  files. `tools/eslint-rules/design-import-policy.test.js` pins the effective policy per file
  class ([lint-format.md](./lint-format.md) → Design layer).
- `src/design/import-graph.contract.test.ts` fails when the barrel reaches a gallery module, when a
  module outside the developer UI, its routes, fixtures and the gallery reaches one, or when a
  require cycle passes through `src/design/`; `src/components/shell.contract.test.ts` keeps
  `src/components/` to the shell ([testing.md](./testing.md)).
- The developer capability gate is `src/features/developer/access/`, the only export of the
  developer feature barrel, so Settings no longer evaluates gallery modules
  ([features.md](./features.md)).
- `ButtonRow` (`@/design`) lays a secondary + primary `Button` side by side and stacks them full
  width, primary first, at accessibility text sizes (font scale 1.786; Android 1.8 and 2.0). The
  onboarding Connect footer uses it ([theming.md](./theming.md) → Buttons,
  [accessibility.md](./accessibility.md) → Buttons). `button-row.tsx` has its own 90% coverage
  key.
- New gallery metas `adaptive-content`, `themed-view`, `icon` and `button-row`; the Button
  `long-strings` row moves to `button-row--long-strings` ([features.md](./features.md) → Design
  system gallery).

## 2026-10-26 — Button family

- `Button` (`src/components/button.tsx`) is the one in-content button: a required closed
  `variant` (`filled`, `tonal`, `outlined`, `text`, `destructive`), `size` (`small`, `medium`,
  `large`) at or above `MinTouchTarget`, `disabled`/`busy` states, an optional text-scaled icon,
  platform press feedback, and a layout-only `style` merged last ([theming.md](./theming.md) →
  Buttons, [accessibility.md](./accessibility.md) → Buttons, ADR
  [067](./decisions/067-button-family.md)). `button.tsx` has its own 90% coverage key
  ([testing.md](./testing.md)).
- `PrimaryAction` is removed; its call sites are `Button variant="filled"`. Onboarding welcome,
  connect and manual import, changelog Continue, personal-event Save/Delete/Add, hidden events
  Unhide and export guide Back use the `Button` variants with their test IDs unchanged.
- `actionText` on `backgroundElement` and `destructive` on `backgroundElement` are documented
  contrast pairs at the body floor ([theming.md](./theming.md) → Contrast).
- Lint: `react-native`'s `Button` and `Touchable*` are banned imports; `local/no-raw-button`
  reports a text button built from a raw `Pressable`, with a ceiling-pinned allowlist of the files
  each later slice migrates ([lint-format.md](./lint-format.md) → Buttons).
- The `button` gallery fixture replaces `primary-action` ([features.md](./features.md) → Design
  system gallery).

## 2026-10-26 — Time-zone correctness

- The mobile unit suite passes in any process zone. `test-mobile-timezones` in `ci-mobile.yml`
  runs it under `Pacific/Kiritimati`, `Pacific/Pago_Pago` and `America/St_Johns`; the
  `test-mobile` coverage run pins `TZ: UTC`. `ci-timezones.contract.test.ts` pins the matrix and
  `npm run test:timezones` reproduces it locally ([testing.md](./testing.md) → Time zones, ADR
  [066](./decisions/066-device-local-date-picker-seam-and-timezone-ci.md)).
- L11: `getTimezoneOffset` from `date-fns-tz` is a lint error; zone offsets come from
  `zoneOffsetMinutes(instant, zone)` in `@/features/calendar/data`
  ([lint-format.md](./lint-format.md), [calendar.md](./calendar.md)).
- The development accessibility probe places its fixtures on display-zone wall-clock hours
  ([calendar.md](./calendar.md)).
- The chrome `DateTimePicker` takes and reports device-local Dates on both platforms; the Android
  day conversion lives in `src/components/chrome/compose-date-day.ts`, pinned to `@expo/ui`'s
  `DatePickerView.kt` by `compose-date-day.test.ts`. The suite-wide picker mock confirms a
  UTC-midnight day in Android date mode ([features.md](./features.md), ADR
  [066](./decisions/066-device-local-date-picker-seam-and-timezone-ci.md)).

## 2026-10-26 — E2E server seeds before it boots

- `ci/e2e-server.sh` compose mode brings up Postgres and Redis, runs the one-shot `db:init`, and
  only then starts the server, because the server reads the database at bootstrap (spec
  `e2e-server-lifecycle`). Proven by `ci/test-e2e-server.sh` (job `test-e2e-server` in
  `ci-build-deploy.yml`). `app/integration_test/README.md` and `docs/agent-dev-environment.md`
  describe this order.
- The seed enables `export-guides-v1` in every environment
  (`server/src/modules/feature-flag/fixtures/feature-flag.fixtures.yml`, proven by
  `feature-flag.fixtures.test.ts`), so onboarding reaches the export guide against a fresh stack.
- The server test environment serves public assets on the dev bucket origin
  (`server/src/config/environments/test.ts`), the exact first-party origin the dev-variant client
  accepts in `EXPORT_GUIDE_ASSET_ORIGINS`, so the e2e backend's export guide parses. The mobile
  allow-list has no test origin. Proven by `server/src/config/environments/test-env.test.ts` (test
  origin equals development origin). A local `server/export-guide-catalogues/` written under another
  origin is stale and must be deleted.
- `01-fresh-user-import.yaml` follows the app's route for the seeded school, which has no intranet
  URL: programme, export guide, URL import. A capped
  `repeat … while notVisible onboarding-import-url` loop taps `export-guide-next` without a
  hard-coded page count.
  `maestro-selectors.test.ts` pins the order and forbids `onboarding-connect-continue`
  ([testing.md](./testing.md), `mobile/e2e/README.md`).
- `KeyboardSafeActionLayout` keeps its sibling action region (`ical-url-submit`,
  `personal-event-save`, the onboarding Continue) right above the keyboard. iOS wraps body and
  actions in `KeyboardAvoidingView` (`behavior="height"`) offset by the owner's measured window Y,
  because the view compares its parent-relative frame with the keyboard's window Y. Android pads
  the region itself and does not use `KeyboardAvoidingView`: there `measureInWindow` starts below
  the status bar (the visible frame's top) while `keyboardDidShow` reports the keyboard top in
  screen coordinates, so the padding is `max(0, ownerY + ownerHeight - (keyboardTop - safeAreaTop))`
  (the safe-area top is the status bar under SDK 56's forced edge-to-edge), recomputed on owner
  layout while the keyboard is up (a resizing window yields ~0) and `0` after `keyboardDidHide`.
  `keyboard-safe-action-layout.test.tsx` pins that arithmetic with a modelled status bar; the
  Android Maestro lane taps the actions with the keyboard open. Neither sees the keyboard window,
  so the real overlap is a device check (inbox).
- `helpers/confirm-ios-deep-link.yaml` waits up to 20 s for the iOS "Open in …?" prompt before
  its optional tap: on a loaded simulator the prompt appeared after the tap had given up and
  covered the app for the rest of the flow.
- On iOS, `NativeSettingsSection` and `NativeSettingsAlert` carry no accessibility identifier,
  because SwiftUI applies a Section's identifier to every row in it. Row testIDs reach Maestro,
  which flow `03-calendar-visibility` needs for `user-calendar-row-*` and
  `user-calendar-visibility-*`. Android keeps section and alert testIDs
  ([theming.md](./theming.md) → Identifiers, pinned by `native-settings.test.tsx`).
- Flow `03-calendar-visibility` taps the visibility switch at `point: "90%,50%"` of its element.
  On iOS a `NativeSettingsSwitchRow` identifier covers the whole SwiftUI `Toggle` row, and only
  the trailing switch flips it; a centred tap lands on the label and leaves the calendar shown.
- Flow `01-fresh-user-import` waits for `calendar-import-result-calendar` after Import before
  `stopApp`. `ical-url-content` unmounts as soon as the request starts, so waiting for it to vanish
  let `stopApp` kill the import before the calendar was persisted.

## 2026-10-25 — Gallery fixtures for shared components

- The gallery holds one fixture per shared primitive: `root-page`, `keyboard-safe-action-layout`,
  `themed-text`, `empty-state`, `error-surfaces`, `primary-action`,
  `native-settings-numeric-editor`, `menu-view`, `date-time-picker`, `glass-surface`, and the
  `design-tokens` page, each with a default story, a `long-strings` story where it shows copy, and
  one story per state ([features.md](./features.md) → Design system gallery). Stateful fixtures
  have a colocated `*.gallery.test.tsx`.
- The WCAG `contrastRatio` helper and `documentedContrastPairs` live in `src/theme/contrast.ts`;
  `theme.test.tsx` asserts them and `design-tokens--contrast-pairs` draws them
  ([theming.md](./theming.md) → Contrast).
- A story opened by a cold or warm deep link puts the gallery index beneath itself, re-applying it
  on Stack state changes until it holds, so Back returns to the index
  ([navigation.md](./navigation.md) → Component gallery).
- L10: `fixture-coverage.contract.test.ts` requires a sibling `*.gallery.tsx` and `*.test.tsx` for
  every `.tsx` under `src/design/` outside its helper list ([testing.md](./testing.md)).
- The `@expo/ui/community/menu` mock wraps the trigger as a button on iOS and, on Android, as a
  `Pressable` with `accessible={false}` that opens the menu on press; the date-time picker mock
  forwards its props and maps `disabled`. The gallery accessibility check skips an
  `accessible={false}` control only when a descendant control carries the role and name, and
  reports it otherwise ([accessibility.md](./accessibility.md)).

## 2026-10-25 — Accessibility device findings

- ADR [065](./decisions/065-icon-text-scaling.md): icons declare their text scaling, and Android
  draws its own glyph box. `src/components/icon.tsx` is the only symbol renderer, with a required
  `scaling: "text" | "fixed"`; a fixed icon keeps exactly its size at every font scale, including
  below 1. Proven by `src/components/icon.test.tsx` (sizes per scaling, font scales 0.8 and 2,
  centered Android glyph, decorative props, Material codepoint pin).
- `lint-format.md`: **L9** bans `SymbolView` from `expo-symbols` outside the `Icon` module
  (`banSymbolView`, exemption block `timecalendar/icon-seam`); type imports stay allowed.
- `accessibility.md`: new **Icon scaling** section; the accessibility text size seam
  (`AccessibilityFontScale` 1.786, `useIsAccessibilityTextSize`, `src/theme/text-scale.test.ts`);
  the brand text cap `WordmarkMaxFontScale` (1.5) on the Home app name and onboarding titles; the
  row chevron cap `ChevronMaxFontScale` (2); iOS settings rows stack at accessibility sizes, the
  stacked value row is plain text that VoiceOver reads as "label, value" once, a row passes its
  value as `value` rather than in `accessibilityLabel`, and a single-word row label shrinks to one
  line instead of breaking mid-word (`native-settings.test.tsx`, `environment-selector.test.tsx`);
  swatches announce translated names with radio/checked or button/selected
  (`color-swatch-picker.test.tsx`); personal-event date/time text follows the device 12/24-hour
  setting through `useUses24HourClock` (`date-time-field.test.tsx`, `format.test.ts`,
  `device-clock.test.ts`), and the iOS picker takes no `locale` so it follows the device language
  and clock (inbox: iOS picker device language); the event-details color dot is decorative and first-line aligned
  (`event-details-screen.test.tsx`).
- `theming.md`: `WordmarkMaxFontScale`, `ChevronMaxFontScale` and the `text-scale.ts` exports join
  the token layer and the `@/theme` surface; `Icon` gets its own bullet; `chrome/native-settings.tsx`
  records the stacked iOS rows and the single-word label shrink.
- `calendar.md`: `CalendarScreen` reads the device clock through `useUses24HourClock`.
- `features.md`: personal events (12/24-hour display, iOS picker on the device locale, swatch names), Home app
  name on `title2`, scrolling onboarding pages with the halved illustration, first-line event
  color dot.

## 2026-10-25 — Design-system gallery

- `/developer/gallery` lists every registered fixture as a native settings section with one row
  per story; `/developer/gallery/[story]` renders one story as the screen under the compact native
  header. Stories deep-link as `timecalendar-dev://developer/gallery/<meta id>--<export>`; an
  unknown id redirects to the index. Both routes are layout-less root Stack siblings of
  `developer.tsx` ([navigation.md](./navigation.md) → Component gallery).
- The whole `/developer` subtree shares `isDeveloperSurfaceEnabled()` and redirects to `/settings`
  under the `production` capability, proven by `developer-routes.contract.test.tsx`. The developer
  page's Design row opens the gallery.
- Fixtures are CSF3-shaped `*.gallery.tsx` modules (`native-settings`, eight stories including
  long French strings; `native-text-entry-dialog`, default, submit-disabled and pending) listed in
  the explicit `src/design/gallery/registry.ts`, behind the `@/design` barrel. Each meta lists its
  story export names in display order (`stories`); a story may declare `platforms`, and the index
  and story route offer it only there (`FloatingAction` and `RadioDialog` are Android-only). Dialog
  stories close on Cancel and Save and reopen from a row behind them. Titles, story names and the
  index row hint are typed `gallery.*` keys in FR and EN.
- The gallery accessibility check covers nested controls on their own. Known violations live in
  `src/design/gallery/known-a11y-violations.ts`, each keyed by story, platform and element with a
  reason and an inbox link; the check fails on an unlisted violation and on a stale entry, so the
  list only shrinks. It holds the Android switch row's inner Material `Switch` in
  `native-settings--switches` and `native-settings--long-strings`
  ([accessibility.md](./accessibility.md) → Proof in CI). The jest Compose `Switch` mock is always
  a control, and `RadioButton` is a control only with `onClick`.
- `/settings-gallery` and the `settingsGallery.*` strings no longer exist.
- Tests: `registry.test.ts` (orphans, uniqueness, meta story order, light/dark × iOS/Android render
  matrix, role and label on every interactive element, nested controls included, known violations
  exact), `no-storybook.contract.test.ts`, the developer-routes contract and the gallery screen
  suites. `src/design/gallery/*.ts` joins the 90% lines and branches tier.
- Lint: `@/design/*` deep imports are banned outside `src/design/**` (`banDesignDeepImports`,
  `timecalendar/design-home`); B-7 forbids `src/design/**` from importing features, routes,
  `@/api/generated` or `@/db` ([lint-format.md](./lint-format.md)).
- React Doctor: `mobile/react-doctor.config.json` turns `react-doctor/no-multi-component-file`
  off for `src/**/*.gallery.tsx` only, since a fixture file holds one component per story; pinned
  by `react-doctor.config.test.ts` ([../react-doctor.md](../react-doctor.md) → Configured
  exceptions).
- ADR [064](./decisions/064-in-house-component-gallery.md): in-house gallery instead of
  Storybook, frozen scope. [accessibility.md](./accessibility.md) carries the device
  accessibility recipe.

## 2026-10-25 — Android design-system device-pass fixes

- `theming.md` (`chrome/native-settings.tsx`): **Placement** rule. `NativeSettingsRadioDialog`,
  `NativeSettingsNumericEditor` and `NativeTextEntryDialog` render after `</NativeSettingsHost>`,
  never inside it; each throws on render inside the host through a private context. Enforced by
  `src/components/chrome/native-settings.test.tsx`, `native-settings-numeric-editor.test.tsx` and
  `native-text-entry-dialog.test.tsx`, listed under "What CI proves".
- `features.md`: the `environment` feature exposes `useEnvironmentSelector`,
  `EnvironmentSettingsRow` and `EnvironmentSelectorDialog`; the developer page places the row in
  its Backend section and the dialog after the native host, proven on Android by
  `features/developer/ui/developer-screen.test.tsx`.
- `lint-format.md`, `navigation.md`: the `banDeveloperTools` lint ban names those three exports,
  so only `src/features/developer/**` (and the environment feature) mounts the selector.
- `accessibility.md`: Home's section titles are `sectionTitle` headers in the populated and empty
  states; the Android date/time field announces its label and value.

## 2026-10-25 — Developer page

- `/developer` is a root Stack sibling (compact header, `src/app/developer.tsx` over
  `src/features/developer/ui`) that redirects to `/settings` when the backend capability is
  `production`.
- It holds three sections: Backend (`EnvironmentSettingsControl`), Test data (import a calendar
  by token, pushing `/dev-import`; development variant only) and Design (the `/settings-gallery`
  entry).
- The Settings hub carries one developer-related element: a last Developer section with a single
  row to `/developer`, rendered when the capability is not `production`.
- Lint: `EnvironmentSettingsControl` is banned outside `src/features/developer/**` and
  `src/features/environment/**`, from the feature barrel and from `@/features/environment/ui/**`
  (`banDeveloperTools`, `timecalendar/developer-tools-home`).
- `/dev-import` returns with `router.dismissTo("/calendar")`: the root Stack's
  `initialRouteName: "(tabs)"` keeps the tabs beneath it, in-app and on a cold deep link alike.
  `router.replace("/calendar")` is the fallback when nothing is beneath.
- `NativeTextEntryDialog` takes `inputKind?: "text" | "code"`; `"code"` disables
  auto-capitalization and autocorrect (SwiftUI `textInputAutocapitalization("never")` +
  `autocorrectionDisabled()`, Compose `KeyboardOptions(capitalization = None,
autoCorrectEnabled = false)`). The developer page's token dialog uses it.
- ADR [043](./decisions/043-backend-environment-reset.md) is amended: the non-production indicator
  lives on `/developer`, reached from Settings' single gated Developer row; its accessible-name
  requirement is unchanged.
- `navigation.md`, `features.md` and `lint-format.md` follow.

## 2026-10-25 — Platform type ramp and ThemedText tone

- `src/theme/typography.ts` defines `TypeRamp` (exported from `@/theme` with `TypeVariant` and
  `TypeStep`): `largeTitle`, `title`, `title2`, `sectionTitle`, `headline`, `body`, `callout`,
  `label`, `footnote`, `caption`, `captionSmall`, resolved per platform (iOS HIG with
  `dynamicTypeRamp`, Android Material 3 with letter spacing; `caption` / `captionSmall` shared).
  `src/theme/typography.test.ts` pins both platforms. ADR
  [063](./decisions/063-platform-type-ramp.md).
- `ThemedText` renders `TypeRamp` steps; `default` → `body`, `small` → `callout`, `smallBold` →
  `label`, `subtitle` → `sectionTitle` resolve as aliases.
- `ThemedText` takes a closed `tone` (`primary`, `secondary`, `action`, `destructive`,
  `onPrimary`), exclusive with `themeColor`, with no brand or tertiary member.
- The header role covers `largeTitle`, `title`, `title2`, `sectionTitle` and `subtitle`, declared
  in an exhaustive typed record; `themed-text.test.tsx` proves the role per accepted `type`.
- `brand-small-text.test.ts` also rejects `type="label"` with `themeColor="primary"`.
- `accessibility.md`, `theming.md` and `decisions/README.md` follow.

## 2026-10-25 — Design-system tokens, color-scheme and font-scaling lint

- `@/theme` exports `MinTouchTarget` (44 iOS / 48 elsewhere), `IconSize`, `StateOpacity`,
  `Elevation.raised` (per-scheme `boxShadow` strings), `Motion` and `Layout.fabClearance`;
  `Spacing` carries `twoHalf` (12) and `fiveHalf` (48). `Colors` carries `outline` (3:1 boundary
  role in both schemes) and `scrim` (overlay, no contrast obligation).
- Every opaque contrast pair documented in `tokens.ts` is computed against its floor in
  `theme.test.tsx` (`documentedPairs`); the test asserts each pair clears its documented floor.
- L1: `useColorScheme` / `Appearance` from `react-native` are lint-banned outside
  `src/hooks/use-color-scheme.ts` (`banDeviceColorScheme`, `timecalendar/color-scheme-seam`),
  as are deep imports of `react-native/Libraries/Utilities/Appearance*` / `…/useColorScheme*`.
- L8: `allowFontScaling={false}` and `{ allowFontScaling: false }` are lint-banned everywhere
  (`no-restricted-syntax`, `restrictedSyntax`); `maxFontSizeMultiplier` caps stay allowed.
- `theming.md`, `lint-format.md` and `accessibility.md` follow.

## 2026-10-25 — UI defect fixes from the design-system audit

- `navigation.md`: the `(tabs)` registration carries `title: t("common.back")`, so iOS back
  buttons of tab-pushed siblings have a localized accessible label under the minimal display mode;
  `src/components/settings-route-structure.test.ts` enforces it.
- `features.md`: the Android personal-event date/time field is a native date dialog followed by a
  native time dialog, committed together as one display-zone wall clock and cancel-safe at either
  step. The Delete label uses `destructive`.
- `theming.md`: brand-colored small text uses `actionText`, never `primary`;
  `src/theme/brand-small-text.test.ts` fails on any `type="smallBold"` + `themeColor="primary"`
  element under `mobile/src/`.
- `features.md`: the Android time dialog follows the device 12/24-hour setting, and a dialog
  confirming an invalid or epoch date closes with the value unchanged.

## 2026-10-25 — Calendar paging spike removed

- The `paging-spike` feature module and the `/dev-paging-spike` route no longer exist. The
  headerless root set is exactly `(tabs)`, `onboarding`, `profile`, `more`, `dev-import` and
  `calendar-import-result`, enforced by `settings-route-structure.test.ts`.
- E02 evidence stays in `docs/perf/E02-spike-evidence.md` and the
  `mobile/perf/samples/spike-d5038fad-*` runs.
- `navigation.md` and `features.md` follow.

## 2026-10-02 — Windowed native ScrollView paging owns the Calendar

- [ADR 062](./decisions/062-calendar-windowed-native-scrollview-paging.md): one windowed native
  horizontal `ScrollView` owns Day/Week paging. Pages are absolute `EpochDay`-based indexes keyed
  `mode:epochDay` in a re-based `±260`-page window with about five mounted pages; the UI thread
  detects settlement and drives the dated header. `react-native-pager-view` serves onboarding only
  (ADR 036). ADRs 019, 033 and 061 point to it.
- `calendar.md` describes the pager, the controller's single committed date, and the
  `CalendarWindowStore` plus per-page `PagePresentationV1` as the timeline's read path;
  `data.md`, `storage.md`, `testing.md` and `features.md` follow. The timeline's per-range live
  queries are replaced by the window store; Agenda and Home keep their range live queries.

## 2026-10-02 — Native paging spike and synchronous UI props

- The dev-only `/dev-paging-spike` route (`paging-spike` feature) renders the E02 spike of
  windowed native ScrollView paging over fixture weeks; it is reachable only by deep link in dev
  variants (features.md, navigation.md).
- Reanimated's `ANDROID_/IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` static flags are on; they change the
  runtime fingerprint (runtime.md).

## 2026-10-01 — Perf variant for the Android performance harness

- `APP_VARIANT=perf` resolves the development runtime under `fr.samuelprak.timecalendar.perf`
  (scheme `timecalendar-perf`) as a profileable release APK with Reanimated profiling, for the
  `mobile/perf/` harness. No EAS profile sets it (runtime.md, eas.md).

## 2026-10-01 — Frozen per-page calendar presentation

- `calendar/data` gains `buildPagePresentation`, a frozen per-page presentation with tile, header
  and accessibility labels and order, and a 16-page LRU cache keyed by `pagePresentationCacheKey`;
  see `calendar.md`. No screen reads it yet.
- The timeline presentation hook builds its presentation once; checklist UIDs come from
  `timelineRangeUids`.

## 2026-10-01 — Calendar window store and table-change seam

- `@/db` exports `subscribeToTableChanges`, a coalesced change listener over a set of tables for
  stores that own their reads.
- `calendar/data` gains the `CalendarWindowStore` (28-day chunks, ±1 chunk prefetch,
  sequence-guarded writes, keep-previous re-reads, explicit `loading | ready | error` page status)
  and its `useCalendarWindow` binding; see `storage.md`. It is not mounted by a screen yet.
- Rejected-row diagnostics remember only the latest read revision, so the set stays bounded while
  paging.

## 2026-09-27 — Blurred iOS bars and flat Android bars on every stack screen

- `buildCompactRootScreenOptions` owns the header surface for the root and onboarding Stacks. iOS:
  `headerTransparent`, content scrolling under it. iOS 26+ uses `headerBlurEffect: "none"` so the
  system scroll-edge effect is the only bar surface (a material stacks on it as an opaque slab);
  iOS 16.4–25 uses `"systemChromeMaterial"`, blurred at scroll top too. Android: Material 3 flat bar on the page `background`, no shadow,
  `text` title and back arrow. Both platforms set `headerTintColor` to `text`: bar buttons use
  the label color, not brand pink. It takes the scheme's `Colors` tokens.
- `useHeaderOverlapInset` (chrome seam) reports the overlapping iOS header height. `RootPage` pads
  by it unless `scrollsUnderHeader`; those scroll roots and `KeyboardSafeActionLayout` use
  `contentInsetAdjustmentBehavior="automatic"`.
- Viewport-filling content (empty states, centred forms, full-page errors) stays still below the
  bar: `headerScrollProps(false)` on its scroller, `scrollsUnderHeader` off. Hidden events,
  Personal events, and Activity toggle it on whether they have rows; the ical-url, institution
  and programme forms and the QR import failure page are fixed below the bar.
- School picker and programme drop their own `headerStyle` / `headerShadowVisible` / repeated
  compact defaults; the school picker keeps its native search bar.
- The school picker list is edge to edge (full-bleed lane) and its search bar takes platform
  default text and tint colors. From calendar management, Android uses the native back arrow
  (it walks up to the parent Stack); iOS keeps a native bar-button back, since UIKit shows none on
  a nested Stack's first screen.

## 2026-09-27 — Calendars on the native settings seam

- Calendars is a native-settings list of navigation rows (name, school, Shown/Hidden) leading to a
  per-calendar page `/user-calendars/[id]`: Name (rename dialog), school, the labelled visibility
  switch with an explanatory footer, and a destructive Delete row. Write failures use
  `NativeSettingsAlert`. The hand-built cards, overflow menu, and React Native switch are gone.
- The seam gained row `subtitle`, `destructive` action rows, and `NativeSettingsFloatingAction`
  (Material FAB, Android only) with `NativeSettingsHost reservesFloatingAction`.
- The Maestro selector guard reads every `*TestID` prop, not only `testID`.
- The iOS `NativeTextEntryDialog` presents as a native SwiftUI sheet with a brand-tinted
  Cancel · title · Save header and a Form field, instead of a transparent React Native modal.

## 2026-09-27 — Settings sub-pages on the native seam

- Added `NativeSettingsAlert` (page-first failure with optional action, announced on mount) and
  `NativeSettingsHeader` (centered brand header hosted as React Native for heading role and font
  scale). Removed `NativeSettingsText`: help copy belongs in section footers.
- Notifications split into three footer-explained sections; sync status renders only on failure.
- About opens with the brand header, which now carries the version.
- The numeric editor carries the brand accent; the iOS selection checkmark is subheadline-semibold.

# Architecture Book changelog

## 2026-09-27 — Native settings chrome foundation

- The Settings tab root shows a native large title; pushed Settings destinations stay compact.
- The `native-settings` seam owns brand tint (iOS Form `tint`, Android `seedColor` on every Compose
  host), row label/value/disclosure styling, optional SF Symbol tile / Material Symbol icons, section
  footers, Material grouped-segment layout, and the Material radio dialog structure.
- Added the theming rule that feature screens never set tint, color, or typography on settings rows;
  the chrome seam owns them. No ADR was added; ADR 060's contract is unchanged.
- Added the dev-only `/settings-gallery` route for device checks of every seam primitive.

## 2026-09-27 — Server calendar-source validation

- Recorded server pre-fetch calendar-source validation: exact known timetable UI paths and
  malformed sources fail before outbound work, while valid exports, failure recording,
  and eventless-feed rejection retain their existing behavior. No ADR or device QA note.

## 2026-09-27 — Calendar conflict input semantics

- Separated the T11 pointer chooser overlay from committed event semantics: each visible event
  keeps its own chronological, identity-backed button while the overlay handles intersecting
  pointer targets (ADR [061](./decisions/061-calendar-conflict-pointer-and-assistive-targets.md)).
- Kept native assistive-technology traversal and activation evidence pending final QA; a failing
  conflict target reopens the scoped D06 design decision.

## 2026-09-22 — Stable simultaneous Calendar classes

- Added complete-day, identity-stable positive-interval packing into minimum equal-width columns, with
  adjacency reuse and unchanged placement through viewport and zoom projection.
- Added geometry-derived target-conflict components and one localized accessible chooser without hiding
  visual events, guessing by z-order, or imposing an event-count threshold.
- Recorded the fixed fabricated 16-event density/frame/node proof and kept supported-density calibration
  plus physical-device accessibility acceptance in their planned later slices; no ADR was added.

## 2026-09-21 — Native notification frequency and horizon controls

- Replaced the notification picker and stepper with Router-pushed SwiftUI choice pages and
  Material radio dialogs while retaining the existing preference keys and shared save runtime.
- Added a settings-specific buffered numeric editor: an iOS Router form sheet and Android dialog
  validate an explicit 1–30 draft and commit only on Done or Save.
- Recorded truthful five-minute and 19:00 Paris processing copy plus the host-test/device-evidence
  boundary. ADRs [056](./decisions/056-compose-native-dialog-behind-chrome.md) and
  [060](./decisions/060-platform-native-settings-composition.md), with project decisions
  [D01](../../projects/native-settings/decisions/D01-native-presentation.md),
  [D03](../../projects/native-settings/decisions/D03-notification-sync.md),
  [D04](../../projects/native-settings/decisions/D04-permission-language-boundaries.md), and
  [D05](../../projects/native-settings/decisions/D05-schedule-and-acceptance.md), remain the
  load-bearing decisions.

## 2026-09-21 — Worldwide native time-zone search

- Replaced the curated display-zone picker with a generated offline tzdb/CLDR catalog, exact-ID
  search, separate remembered manual intent, and non-destructive runtime fallback.
- Kept one effective-zone seam and unchanged event-instant, floating all-day, and notification
  semantics; added a native Router chooser with one inset-aware lazy-list owner (ADR 035).

## 2026-09-21 — Durable notification preference synchronization

- One app-lifetime notification runtime now owns token listening, current-snapshot subscription
  PUTs, serialized coalescing, bounded active retries, and route-independent save status.
- Backend-bound dirty/generation metadata survives restart without persisting tokens, calendar IDs,
  DTOs, errors, timers, or queued payloads; generation and runtime identity guard acknowledgment.
- Backend environment reset aborts current work, cancels retries, clears synchronization metadata,
  and makes prior-runtime completions inert.

## 2026-09-21 — Platform-native settings, theme, and language

- Moved the Settings hub and About consumers onto one theme-aware SwiftUI Form or Material list
  behind the chrome boundary, preserving destinations, summary, badge, weekend, and environment state.
- Added inline iOS theme/language choices, cancellable Android radio dialogs, and a Router-owned iOS
  language page without introducing a second navigation or scroll owner.
- Added one root `useLocales()` synchronizer for system language mode; explicit choices remain
  authoritative and duplicate supported-locale events are inert.

## 2026-09-20 — Calendar timeline visual hierarchy QA

- Refined date headers with localized narrow weekday glyphs, larger numbers, dark secondary date
  text, and a fixed filled circular Today badge with an independent primary weekday cue.
- Removed the clipped midnight and duplicate current-time gutter labels while retaining complete-day
  geometry and one localized accessible status on the committed current-time rule.
- Unified vertical separators and major hour lines on the separator token, kept half-hours
  subordinate, and moved 01:00–23:00 gutter labels to compact secondary typography.

## 2026-09-19 — Calendar reads and opens ordinary local timed classes (T09)

- Added bounded three-page SQLite reads through a total V1 timed/date-only domain boundary with
  shared visibility/hidden/cancelled filtering and aggregate-only malformed-row diagnostics.
- Added immutable page models and ordinary same-day timed tiles with live-scale geometry, compact
  multi-line title/location presentation without ellipses, rounded asymmetric day-column spacing,
  checklist progress, committed-page accessibility, and original-UID details routing.
- Kept page navigation local-only and retained later slices for overlap, all-day, spanning, instant,
  DST-transition, and density behavior; native owner acceptance remains required on the exact build.

## 2026-09-20 — Complete calendar import finalization

- Added attempt-bound create/resolve/upsert checkpoints and one serial calendar-sync coordinator
  with a coalesced post-current pass for import.
- Made a parameter-free root result own event hydration and transactional success, then reuse the
  existing Calendar tab through root-targeted dismissal (ADR 059).
- Replaced QR/iCal inputs with accessible progress and bounded source recovery, and stabilized
  provider-selection chrome across loading, failure, and content.

## 2026-09-18 — Calendar opens around the current time (T08)

- Added one controller-owned, lifecycle-scoped minute clock shared by Today and the owned timeline's
  shaped current-time rule and accessible gutter chip.
- Fresh mounts place now at the named 30% inset-aware viewport fraction, clamped to the complete day;
  mounted views retain their scroll position across clock, foreground, geometry, and generation changes.
- Replaced the broad timer assumption with executable ownership, cleanup, minute-alignment, and
  no-continuous-animation contracts while keeping the renderer itself timer-free.

## 2026-09-18 — Worklet safety is machine-checked

- `features/calendar/data/time-grid.ts` is worklet-by-default: every export carries the
  `"worklet"` directive except Intl-bound `nowIndicatorPosition`, pinned JS-thread-only.
- Added `local/no-js-call-in-worklet` (repo-local ESLint plugin, `mobile/tools/eslint-rules/`)
  and time-grid's "UI-thread (worklet) contract" suite, so a non-worklet call from the UI
  thread fails lint or CI instead of only the device.
- Added the UI-thread line to the definition of done.

## 2026-09-17 — Resizable native Calendar (T07)

- Revised ADR 042 for portrait, both landscapes, and resized iPhone/iPad windows while retaining
  iOS 16.4/Android API 24, automatic insets, CNG ownership, and fingerprint isolation.
- Added atomic clock-anchor-preserving Calendar geometry revisions and disposable generated-native
  proof for both platforms.

## 2026-09-17 — Calendar zoom (T06)

- Added one continuous 40–120 px/hour Day/Week scale across every clock primitive and all three
  native pages, with UI-thread focal-preserving pinch geometry over the existing native owners.
- Added shared validated zoom persistence plus localized, bound-aware native menu commands that
  preserve the inset-aware viewport center and announce one settled percentage.
- Deterministic host coverage proves geometry, persistence, lifecycle and renderer inventory;
  native arbitration, assistive behavior and low-end timing remain revision-bound device evidence.

## 2026-09-14 — Calendar Day/Week mode (T05)

- The owned timeline now renders Day and Week through the same three-page native pager and one
  vertical scroll owner, with mode-aware civil stepping and stale-generation cancellation.
- The validated Day/Week/Agenda choice persists per installation and survives backend reset;
  date and clock offset remain fresh-process state.
- Native partial-drag, restart, visible-hour and assistive-technology checks remain owner evidence;
  current-time, complete direct-intent, and Agenda active-section transfer stay in later slices.

## 2026-09-14

- Reshaped the T04 owned renderer around PagerView's callable Reanimated event seam: native
  fractional progress now writes shared values and drives the pinned header through an animated
  style on the UI thread. The shell is a bounded composition over one coordinator and passive
  header/canvas/grid units, with React Compiler ownership replacing manual memoization. Existing
  five/seven-day presentation, seven-day paging and Agenda behavior remain unchanged.

## 2026-09-12

- Added T04 dated week columns: one pinned localized header and matching five/seven-column
  full-day pages derive from an explicit Monday-first civil-week policy. A default-on,
  environment-independent Show weekends switch lives beside calendar management in Settings;
  hiding weekends leaves seven-day paging, Agenda dates/content, and settled clock offset intact.
  Today has an outlined typography cue plus localized semantics. Event tiles, current time,
  selectable dates, day mode, and zoom remain absent.
- Repaired T03 around platform-native motion: a native vertical ScrollView now owns inertia
  and automatic tab-bar insets, the installed native PagerView owns week paging, filled
  hairlines remain static in scroll content, and development pages regain stable week tints
  and labels. Settled native clock offsets are retained and Calendar tab reselect no longer
  resets the retained hour.
- Added T03 full-day movement to the owned Calendar shell: explicit 00:00–24:00 major/minor
  geometry, one pinned hour gutter and shared vertical offset, immutable one-finger axis lock,
  explicit nullable device clock-format input, bounded inertial settlement, and retained clock
  position across week revisions and Week/Agenda switches. Events, weekday columns, current-time
  positioning, day mode, and pinch/zoom remain absent.
- Added T02 one-week paging to the empty owned Calendar shell: explicit Monday-first civil
  arithmetic, a bounded previous/current/next strip, UI-thread gesture translation, revisioned
  atomic settlement, reduced-motion behavior, labelled platform-sized controls, hidden neighbour
  semantics, and one accepted-week announcement. Hour grids, columns, events, vertical scrolling,
  day mode, pinch/zoom, and far-date controls remain absent.
- Replaced the patched third-party Calendar timeline with the T01 feature-owned React Native
  shell: one localized semantic date heading and stable themed canvas, with Week/Agenda as the
  only working view choices. Agenda refresh, checklist progress, stored-event access, and unified
  event-details navigation remain intact. Events, paging, vertical scrolling, weekday columns,
  day/week switching, current-time presentation, gestures, and zoom remain intentionally absent.

## 2026-09-08

- Added ADR 058 and the binding Activity virtual-page contract: oversized source logs become
  deterministic valid fragments, fragment zero replaces an old id-keyed cache row, sortable
  later ids preserve traversal order after persistence, version 1 cursors remain readable, and
  version 2 resumes at an exact atomic-entry position. The client limit of 50 now explicitly
  combines with the server's 900,000-byte serialized-envelope target.

## 2026-09-07

- Delivered the native mandatory export-guide journey: data-driven unlisted provider selection,
  immutable page snapshots, contiguous Stack history, fail-closed manual/QR/iCal guards, localized
  accessible recovery and image degradation, and closed privacy-safe telemetry. ADR 047 now treats
  guide completion and manual handoff as process-ephemeral route legality rather than allowing
  production no-draft imports.
- Added the native export-guide data boundary: one response-aware generated operation, complete
  schema-v1 defensive validation, data-driven provider resolution, immutable snapshots, and a
  backend-bound atomic LKG registry with strict conditional-response and 24-hour freshness rules.
  School selection now projects the neutral exact-version guide reference; no UI or journey state
  is persisted.
- Recorded the server-owned export-guide contract: an exact localized, versioned catalogue lives
  behind a controller-local `/v1` route, while school responses carry a required neutral reference
  rather than page content. OpenAPI remains generated from built Nest output before the committed
  Orval client, with both generated surfaces changed together.
- Recorded Activity's fail-closed release posture: its existing feature ownership remains
  unchanged, while one candidate-bound record now owns frozen capacity, privacy, compatibility,
  native, rollout, and rollback evidence. Production approval requires every row to pass.
- Applied ADR 054's page semantics to the remaining consumers: Settings keeps localized section
  casing, About uses one standard-lane gutter with gutterless readable prose caps, Home shares the
  left-aligned section empty-state rhythm, and Feedback/Programme join personal events on the
  keyboard-safe body/action and semantic primary-action contracts. Native Programme Skip placement
  and all feature behavior remain unchanged.
- Added ADR 056 and the controlled native text-entry dialog chrome exception: calendar rename now
  composes SwiftUI or Material 3 fields, progress, and actions around one retained native buffer,
  while validation, persistence, success, and cancellation remain feature-owned. Calendar-management
  top rhythm now scrolls with its populated list, and Rename carries native platform iconography.
- Added ADR 057: daily native smoke now contains exactly the fresh-user real URL import,
  personal-event lifecycle, and subscribed-calendar visibility journeys. Static inventory,
  selector, harness, and classifier gates remain baseline CI; broader release-candidate parity
  is human-directed exploratory acceptance.
- Applied ADR 054 to the exhaustive root and nested-onboarding route inventories: ordinary pushes
  now share compact localized chrome, caption-first page rhythm, and one measured `RootPage` while
  branded, redirect, development, camera-content, and platform-sheet exceptions stay explicit.
- Adopted shared text-only empty states for loaded-empty Personal events and User calendars while
  preserving loading gates, list/scroll/keyboard owners, native actions, selectors, and state behavior.
- Added ADR 054 and the shared compact root Stack, measured page/intro, illustrated empty-state,
  semantic filled-action, and keyboard-safe action-region contracts. Activity, Hidden events, and
  the personal-event editor are the representative consumers; platform-native action placement
  and screen/list/safe-area ownership remain feature-owned.
- Made native Android and iOS E2E a conditional daily/manual health signal rather than an
  ordinary feature gate. The preceding scheduled attempt bounds change detection, one immutable
  SHA feeds both platforms, and fast selector/harness/workflow checks remain baseline proof
  (ADR 055).
- Staged ADR 047's approved export-guide amendment: when the native mandatory guide is implemented,
  production manual-import, QR, and iCal routes require an in-memory completion proof while the
  draft remains process-ephemeral; a persisted catalogue is content cache and cannot restore the
  journey or completion proof. Current no-draft behavior remains authoritative until that
  implementation updates navigation and removes the transitional clause.
- Added the reproducible mobile React Doctor contract: an exact lockfile pin, advisory full scan,
  warning-blocking changed-code CI gate against `origin/main`, normalized owned diagnostic report,
  and standalone mobile dependency boundary (ADR 053).
- Recorded the adopted responsive-lane ownership for Settings, management and Activity lists,
  readable preference/form/prose content, About's nested prose bounds, and changelog content in
  its actual native presentation owner.
- Recorded responsive presentation ownership for onboarding, school selection, and calendar
  sources: readable forms and welcome regions, standard collections, full-bleed QR camera with
  bounded guidance, and readable rename content inside its existing modal. Compact welcome content
  has one shared gutter; flow, source, permission, and navigation behavior remain unchanged.

## 2026-09-06

- Added the measured responsive layout contract: typed compact/tablet boundaries, readable,
  standard, and full-bleed lanes, adaptive gutters, optional-column eligibility, and the shared
  hook/container seam. Native chrome, environmental insets, presentation, and overlay anchoring
  remain with their existing owners; ADR 042's portrait device contract is unchanged.
- Recorded feature ownership for the decomposed personal-event editor controller, field/action
  sections, color picker/presets, and date/time field. The native picker remains behind the shared
  chrome seam. This applies ADR 014 unchanged; it introduces no new Architecture Book rule or ADR.
- Recorded the onboarding welcome screen's feature-owned page, direct native-pager,
  control, grouped-indicator, and coordinator composition. Decorative entrance opacity and
  indicator width now use Reanimated with live reduced-motion snapping and owned cleanup;
  ADR 036's native page-selection contract is unchanged.
- Added the supported Reanimated/Worklets Jest setup posture for feature-owned animation and
  kept component proofs centered on rendered outcomes, user behavior, and focused lifecycle
  ownership.
- Updated the reduced-motion guidance to name Splash and onboarding as current feature owners,
  including onboarding's live feature-local hook; shared accessibility infrastructure remains
  deferred until another feature demonstrates the need.
- Recorded the user-calendar management structure: bounded screen, row/menu, and native-switch
  modules; one calendar-ID-keyed virtualized list; and a screen-owned optimistic visibility
  controller that preserves single-flight writes across row unmounts, holds successful targets
  until reactive acknowledgement, rolls failures back to the latest canonical value, and yields
  immediately to later canonical changes. The existing event-source visibility seam is unchanged,
  and the reversible source-only refactor adds no ADR.

## 2026-08-31

- Refined ADR 038's structural Maestro retry provenance for nested flows: only a failed
  `runFlowCommand` that remains the live lower-depth ancestor of the final failed startup command
  is a propagated child status rather than an independent veto. Same-depth or closed wrappers and
  every failed child assertion/interaction remain terminal; assertion-first and four-attempt
  bounds are unchanged.
- Recorded explicit QR import failure recovery: a rejected valid scan stays debounced, Retry
  reuses its captured normalized URL and draft-derived create fields, Scan another QR is the only
  action that re-arms the camera, and the manual-iCal escape preserves the Stack-scoped draft.
  Promise settlement after unmount is inert, and each rejected invocation is recorded once with
  constant, private-data-free context. This remains inside ADR 017/047 and adds no new ADR.

## 2026-08-30

- Added the two-calendar real-server Activity fixture rule: establish a server read watermark, then add exactly 52 unread rows across the fixed 50-row page boundary. Recorded positive-first selectors and the no-KVM split between local integration/syntax evidence and post-merge native CI.
- Added the AA-verified `positive` and `informational` semantic status tokens, the thin root
  `/activity` route and grouped cached timeline, and the Settings Activity entry with a reactive
  unread badge. Ticket 5 owns user-driven refresh/pagination and cache-bounded read marking;
  screen-open, foreground, push, and post-sync triggers remain Ticket 6's boundary.
- Promoted three load-bearing calendar naming/import rules to indexed records: ADR 050 makes token
  possession the complete shared rename capability and accepts last-write-wins; ADR 051 preserves
  Flutter compatibility by keeping `/v1` controller-local rather than enabling global NestJS
  versioning; ADR 052 keeps eventual name convergence narrow and separate from event replacement so
  sync cannot overwrite the client-only `visible` flag. The binding rename and convergence rules in
  `features.md` now link to ADRs 050 and 052, and the path-level versioning rule in `data.md` links
  to ADR 051; the ephemeral import draft remains separately recorded in ADR 047.
- Wired every Activity trigger into the ADR 048 seam and recorded the wiring as **ADR 049**
  (TIM-399). The trigger table is now: pull-to-refresh and a relevant `calendar_changed` /
  `calendar_digest` push and a successful calendar sync **force** a refresh; opening the
  Activity screen and returning to the foreground refresh **passively**, which the seam
  answers for free inside the persisted five-minute window; cold launch gets **no code** —
  the startup sync's post-storage refresh is its trigger, so an offline cold launch issues
  nothing, by design rather than by omission. Foreground means `background → active` only:
  iOS raises `inactive → active` for a notification-shade pull or an incoming call, and
  neither is a return to the app (decisions/049, calendar.md, features.md).
- Recorded the rule that makes **a calendar-sync success stay a success**: silent host/runtime
  edges (sync, push and foreground) fire an unawaited `void refreshNewestPage(...)` with no
  `catch` and no outcome inspection. An Activity failure therefore cannot reach sync's
  `isError` — `refreshNewestPage` never rejects (ADR 048), and sync never reads its
  `{ status: "failed" }` outcome. The Activity screen is the deliberate exception: screen open
  and pull-to-refresh await and expose the shared outcome so failures can be shown over cached
  content. The distinction reads like an omission at the silent edges, which is why it is
  written down (decisions/049, calendar.md).
- Amended **ADR 028**: notification receipt now fans out to **two independent** cross-feature
  seams — the calendar sync and the Activity refresh — with the Activity call deliberately not
  chained onto the sync's promise, so the push guarantee survives a sync that fails. It is
  gated on the message **action**, not on `parseNotificationRoute(…) !== null`: a
  `calendar_changed` with an undecodable `payload` is still a real calendar change, so routing
  declines to navigate while Activity still refreshes. The routing decision itself is unchanged
  (decisions/028, firebase.md).
- Added lint boundary **B-6** (`timecalendar/calendar-sources-is-a-leaf`): calendar-sources may
  not import `@/features/activity`, because the Activity data layer imports calendar-sources and
  the reverse edge closes a module require cycle whose failure mode under Metro is an `undefined`
  binding at module init — invisible to `tsc` and to `boundaries`. The removal prune is inverted
  rather than banned outright: `useActivityOwnershipPrune` observes the held-calendar set from the
  Activity side. Carried with it, the caveat the config cannot state: **a flat-config block that
  ADDS a ban must re-call `restrictedImports([...])`**, because flat config replaces rule options
  rather than merging them — a block listing only its own pattern would silently switch every
  base seam ban off for that directory with lint still green, so a green lint run does not prove
  such a block works (lint-format.md).
- Corrected a false sentence in calendar.md rather than inheriting it: sync does **not** run at
  foreground/resume. `AppState` is wired in exactly two places in `mobile/src`, and neither
  triggers a calendar sync. TIM-399 added the second of them for Activity only (calendar.md).

- Recorded the calendar rename surface and, load-bearing, the rule that the sync path
  converges calendar names through the narrow `updateName(id, name)` write and must never
  `upsert` a `user_calendars` row or route through `fromCalendarForPublic`, which hard-codes
  the client-only `visible: true`. A full-row write there would silently unhide a hidden
  calendar on every sync; no lint rule or type can express "this write must stay narrow", so
  it is prose (R-1). Also recorded that rename persists the name the **server** returned
  rather than the typed input (that is what makes two devices agree), that the event replace
  and the name write-back are deliberately two failure domains, and that every calendar-name
  label goes through `effectiveCalendarName` with the "My timetable" / "Mon emploi du temps"
  fallback — a display substitution that never rewrites the stored value (features.md).
- Recorded the institution → programme → Connect → manual-import journey and its ephemeral,
  Stack-scoped import draft as **ADR 047**. The draft is held in React state behind a provider
  mounted once on `src/app/onboarding/_layout.tsx` — never MMKV, never SQLite, no new global
  store — so "leaving the journey clears it" and "a restart clears it" are properties of where
  the provider lives rather than code that can be forgotten. The read hook is total: outside the
  provider it returns "no draft", which _is_ the contract for the deep-linkable QR and iCal-URL
  routes (`name: ""`, `schoolName: ""`), not an error (navigation.md, features.md, decisions/047).
- Required calendar creation to send **exactly one** institution representation, by key absence:
  a listed draft sends `schoolId` with no `schoolName` key, an unlisted draft the inverse. The
  server validates the pair with mutually exclusive `@ValidateIf` conditions, so a body carrying
  both keys is rejected even when one is `undefined`. The derivation is one pure function and the
  create seam takes the fields as a parameter, so the wire shape is provable without React
  (features.md).
- Extended that same `effectiveCalendarName` rule to the event-details calendar label, the one
  name surface the rename work did not reach — the measured reason it is a rule rather than a
  preference is that 119 511 of 444 028 live calendars hold whitespace-only names and `" "` is
  truthy, so `name || fallback` rendered a blank value under the "Calendar" label (features.md).
- Extended the `/feedback` route's bounded optional parameters with `calendarName`, the normalized
  programme name from a failed import, omitted when empty. `gradeName` stays unsent: "formation" is
  a programme of study, not a grade (navigation.md, features.md).

- Added the Activity refresh coordinator — the single bounded fetch and pagination seam every
  Activity trigger shares — and recorded two decisions in **ADR 048**. First, **single-flight is a
  module-level promise, not TanStack Query**: the callers (calendar sync, the push handler, the
  app-lifecycle listener) are plain modules where a hook is uncallable, `fetchQuery` dedup would
  write to the query cache Activity must stay out of, and the five-minute freshness clock must
  survive process death, which an in-memory `dataUpdatedAt` does not. The newest and older pages
  hold independent slots, so a backfill can neither block nor be blocked by a forced refresh.
  Second, **no Activity request is issued with a token count outside 1–100, on either path**: the
  server short-circuits an empty token array before it distinguishes a first page from a following
  page, so a zero-token request is a deliberate `200` that clears the unread badge on the newest
  page and **permanently** sets `olderPageComplete` on the older page — neither recoverable by any
  later refresh. The guard belongs on the request precondition and nowhere else; suppressing
  `nextCursor: null` instead would restart pagination forever at the end of history (data.md,
  features.md, ADR 048).
- Added **B-5**, the Activity seam boundary: only `src/features/activity/data/**` may import
  `@/api/generated/calendar-logs/**` or the `activityLogs` / `activityState` bindings from `@/db`.
  B-1 does **not** already give this — B-1 is _sublayer_-scoped, so it permits any feature's
  `data/` to issue calendar-log requests; a single-feature restriction is not expressible in
  `eslint-plugin-boundaries` against a file inside one element. Implemented with the existing
  `no-restricted-imports` seam-ban idiom (`banActivitySeam`, mirroring `banCalendarKit`), the table
  half using `paths` + `importNames` because every feature legitimately imports `@/db` — just not
  those two bindings (lint-format.md, ADR 048).
- Noted in the ADR index that **`047` is claimed by an open PR** as well as the existing `045`
  reservation, so this ADR took `048`. An ADR-number collision is invisible to git; the next author
  must check open PRs (`gh pr diff <N> --name-only | grep decisions/`), not just the highest merged
  number (decisions/README.md).

## 2026-08-29

- Split the two meanings of "server E2E". `server/npm run test:e2e` is now a committed,
  dependency-free in-process Nest HTTP smoke with its own discovery root
  (`server/test/jest-e2e.json`, `test/**/*.e2e-spec.ts`) that cannot rediscover the
  `server/src` unit suite, enforced as a named `Run server E2E tests` step in
  `ci-build-deploy.yml`; `ci/e2e-server.sh` keeps sole ownership of the real-backend
  lifecycle behind Maestro and legacy Flutter device E2E. `--passWithNoTests` is banned
  so an empty E2E suite stays red. No ADR: this restores a documented gate and records
  existing ownership rather than making a costly-to-reverse choice (testing.md).
- Recorded that the committed spec now carries `PATCH /v1/calendars/{token}` (token-authorized
  calendar rename), served by a second controller with a path-level `/v1` prefix rather than by
  NestJS global versioning, which stays disabled so the existing unversioned calendar read, create
  and sync routes keep serving Flutter release builds. Generalized the `/v1` rule from "exactly one
  route" to "a path-level prefix per controller" now that `POST /v1/calendar-logs/search` is a
  second instance of the same pattern. The epic's architecture decisions record is owned by a later
  ticket; this entry states the contract fact only (data.md).
- Added the device-local Activity model: the `activity_logs` and `activity_state` tables, an
  additive migration, and the `activity` feature's data layer. Two decisions are recorded in
  ADR 046. First, the cache is **merged by server log id, never drop+replaced** — history is
  cursor-paginated, so a replacing newest-page refresh would delete every older page a student
  had backfilled and shrink the offline timeline to one page; upsert identity is also what makes
  a repeated page, an overlapping page and a restarted pagination chain idempotent. Second, the
  **read watermark is server-issued time**: a device-clock watermark on a phone whose clock is
  set forward hides every subsequent change permanently, and set backward re-marks read history
  as unread forever. The one-year prune cutoff derives from server time for the same reason, and
  `lastSuccessfulRefreshAt` stays device time by design — the two clocks in one row are the point
  of the record, not an inconsistency to unify (storage.md, features.md, ADR 046).
- Grew the single backend-bound reset list from four tables to six. `switch.ts` calls
  `resetBackendDatabase()`, so there remains exactly one list and the environment switch needs no
  separate change; a table missing from it would leave another environment's private schedule data
  on the device (storage.md).
- Required a migration's upgrade path to be proven against **real SQLite**, not only against the
  suite-wide expo-sqlite mock: the committed SQL is applied to an in-memory `node:sqlite` database
  on a fresh install _and_ on top of a database already holding rows in every earlier table. The
  mocked seam can only prove runner wiring, and a migration that fails on an installed database is
  a data incident. No ADR: this tightens the existing testing contract for a surface the Book
  already calls sensitive (storage.md, testing.md).
- Left ADR `045` free. The open source-recovery PR carries an ADR numbered `044` that collides
  with the merged `044` and renumbers to `045` on rebase; an ADR-number collision is invisible to
  git because two different filenames merge as two clean adds (decisions/README.md).
- Added the E2E **seed-date contract**. The server seeds the smoke calendar once, at the start
  of a native job that runs well over an hour, while the agenda's window is
  `[today 00:00, today + 7 days)` and forward-only, recomputed from the device clock each time
  a flow mounts it — so a job crossing UTC midnight drops every seed-day event out of the
  agenda. Run 33220510226 hit exactly that: `hidden-events` reached the agenda on the day after
  the seed, saw `No events this period.`, and a pure date defect failed looking like a broken
  hide. A fixture asserted through the agenda is now anchored on the **next** UTC day with a
  date-neutral title (`E2E Hide Seminar`), and a non-hidden control shares its target's day
  (`E2E Hide Control`) — a control that does not outlive the crossing its target survives stops
  guarding against an empty view on precisely the run that empties it. `home.yaml` keeps the
  seed-day anchor because it asserts the _today_ timeline and no other anchor satisfies it;
  that residual one-midnight exposure is recorded and pinned, not fixed. The event set moved
  behind a pure `buildE2eCalendarEvents(now)` so the contract is provable without a database
  (`server/src/scripts/seed-e2e-calendar.spec.ts`). No ADR: this applies the existing seeded-
  round-trip contract to the seed's dates and reverses in one commit (testing.md).

## 2026-08-28

- Isolated four mobile Jest suites from declaration order by awaiting RNTL 14 async helpers and
  adding targeted exception-safe teardown for one-shot mocks, spy implementations, and MMKV test
  preferences. Global mock restoration remains prohibited because it would remove harness-owned
  native spies. No ADR is needed: this applies the existing test-isolation contract without a
  costly-to-reverse architecture decision (testing.md).
- Required suite-owned spy history and queued one-shot implementations to be reset through
  exception-safe, targeted teardown before another test runs, while preserving persistent
  `jest/setup-*.ts` spy wrappers. The splash dismissal suite is the concrete pattern; this is an
  R-4 test-harness leaf fix and adds no ADR (testing.md).
- Removed the persistent non-production environment marker. The Settings environment entry is now
  the single non-production indicator and must expose the effective environment in its accessible
  name on both platforms; no environment surface may consume layout insets or otherwise change
  screen composition relative to a production build, so headers can be integration-tested and
  screenshotted at their shipped position. Supersedes the marker consequence of ADR 043
  (043-backend-environment-reset.md, features.md).
- Set an explicit per-test time budget for the Jest harness (`testTimeout: 30000`) with a
  config-drift guard at a 20 000 ms floor, resolving the baseline gate's named intermittent —
  a per-test timeout misread as a `getByText` miss. ADR 044 records the measurements and the
  binding rule: the budget is a harness capacity setting and may never be cited for a longer
  query wait, a retry, or a weakened matcher. Also added `usePlatform`
  (`src/test-support/platform.ts`) so a `Platform.OS` override always restores, a separate
  latent order dependence (testing.md, ADR 044).
- Added fetch-time ADE iCal normalization to a rolling UTC window from 12 calendar months
  before through 12 months after each fetch. Rewrites remain ephemeral so source URLs are not
  persisted with expiring dates, while existing sync cadence and school-specific exceptions
  remain unchanged (calendar.md).
- Added the nullable school dark-logo API contract and mobile theme selection with required light
  fallback. ADR 041 records the relative-key server mapping, generated-client obligation, and
  additive Flutter/web compatibility (data.md, theming.md, features.md).

## 2026-08-27

- Added the independent backend capability, fixed endpoint allowlist, visible preview/development
  selector, persistent non-production marker and journaled destructive cross-store reset. ADR 043
  records fail-closed production behavior, state classification and the future-auth participant
  invariant; all four release fingerprints changed and require fresh native builds.
- Bound the iOS `preview` submit profile to public App Store Connect app `1479613630` while keeping
  production and Apple account/team credentials environment-backed. Focused Jest and direct `jq`
  checks guard the destination; no build, signing, upload, or submission occurred (eas.md,
  `mobile/EAS.md`).
- Restored the iPhone+iPad App Store continuity contract while retaining portrait-only,
  full-screen behavior and intentionally disabling iPad multitasking. Source-config tests and a
  disposable generated-native assertion enforce device families `1,2`, full-screen presentation,
  and portrait-only iPad orientations. Refreshed iOS fingerprint evidence records the required
  fresh signed preview binary and OTA incompatibility; no build or submission occurred (ADR 042,
  runtime.md, eas.md, `mobile/EAS.md`).
- Established the worktree-scoped local Compose entrypoint and the reusable
  Postgres/Redis-only prerequisite for OpenAPI generation and server tests, while
  preserving `ci/e2e-server.sh` as the E2E lifecycle owner (testing.md).

## 2026-08-26

- Made contact-service 503 failures explicitly retryable in Feedback while retaining
  form values, added equivalent accessible FR/EN guidance, and redacted `/contact`
  request/response bodies from development API diagnostics (data.md, features.md).
- Made iOS submit profiles target the existing App Store Connect record with the committed public
  `ascAppId`; EAS-managed API-key authentication remains off-repo. Removed literal `$EXPO_*`
  strings because `eas.json` does not shell-expand field values (eas.md, `mobile/EAS.md`,
  `mobile/eas.json`).
- Confirmed from the signed local iOS preview artifact that `eas build --local` stamps the selected
  profile's `expo-channel-name` into `Expo.plist`; removed the incorrect deferred
  `updates.requestHeaders` work (eas.md, `mobile/EAS.md`).
- Wired preview and production native builds to signed xprem delivery: one validated
  `OTA_CHANNEL` source, exact endpoint/app/branch headers, embedded public certificate metadata,
  development OTA disablement, and retained independent EAS linkage. SDK 56 fingerprint evidence
  records conservative per-channel iOS/Android runtimes plus a native-change control; no
  `.fingerprintignore` weakens native config protection (ADR 037, eas.md, `mobile/EAS.md`).
- Recorded the live xprem endpoint and TimeCalendar app UUID plus xprem's database-managed
  per-app signing mode, single public certificate path/fingerprint, and private-key custody
  boundary. Client endpoint/header/channel/certificate wiring remains downstream (eas.md).
- Removed `docs/mobile/build-infrastructure/` and its `mobile-build-infrastructure-guidance`
  spec: the pack recommended EAS Build for signed binaries and a separate `internal-store`
  profile, both rejected by ADR 040, and had no surviving content that `eas.md`,
  `docs/mobile/releases/` or the ADRs did not already carry. Corrected the release guide's
  remaining "EAS build ID" wording to the local artifact record.
- Made `preview` a store-distributed profile (`app-bundle` + store `.ipa`, `autoIncrement`, own
  `submit.preview`), moved store binary production to `eas build --local` on the macOS host with
  EAS retained as credential authority and upload transport, established annotated tags on `main`
  as the release selector, and prohibited promoting a build across channel lanes. ADR 040 records
  it and supersedes decision 2 of ADR 006; decision 1 (the `fingerprint` policy) is unchanged
  (eas.md, `mobile/EAS.md`, `mobile/eas.json`).
- Marked `docs/mobile/ota/` and `docs/mobile/build-infrastructure/` as exploration rather than
  rules, and indexed `docs/mobile/releases/` from the Architecture Book and the rules pointer, so
  the binding release contract has one home.

- Isolated each top-level Maestro flow in its own CLI/XCTest lifecycle while retaining one
  shared backend lifecycle, and bounded iOS retries to positively classified startup-only
  transport failures so assertion and application failures remain terminal (ADR 038,
  testing.md).

## 2026-08-25

- Ratified signed, self-hosted xprem OTA delivery with Cloudflare R2 assets, the existing
  production Postgres control plane without ClickHouse, fingerprint runtime compatibility,
  deliberately imperative channel/rollout controls, non-blocking launch, silent one-attempt
  foreground-boundary application, and five bundle-identity Crashlytics keys (ADR 037,
  eas.md, firebase.md).
- Reconciled `architecture.md` so this file is the canonical Architecture Book rule-change log,
  while Git retains implementation history and detailed diffs.
- Added the bundled Changelog history and tabs-only once-per-version sheet contract. ADR 039
  records the integer MMKV gate, fresh-install suppression, OTA semantics, and Phase 09 import
  ordering.
- Replaced the interim onboarding welcome with a neutral, localized three-page carousel and adopted the feature-local `react-native-pager-view` native bridge. ADR 036 records its native paging/event contract, suite-wide Jest seam, autolink/no-permission posture, and fresh-binary fingerprint consequence.
- Added the layered Feedback root route, validated last-e-mail persistence, existing
  generated contact-client seam, Settings support entry, and DTO-bounded report action
  for recorded iCal import failures. Contact failure telemetry remains body-free.

## 2026-08-08

- Added the curated display-timezone preference (`settings.timezonePreference`,
  `"system"` + 10 French zones) resolved at one settings-prefs seam
  (`resolveTimezone`/`useDisplayZone`); every rendered event time and day
  boundary is zone-threaded explicitly (formatters, day keys, bucketing,
  now-indicator, calendar-kit `timeZone`), all-day events stay floating, the
  greeting stays device-local, and the notification subscription follows the
  same zone with a resolved-zone re-registration trigger (ADR 035, calendar.md,
  features.md).
- Aligned the notifications feature to the server's v2 wire contract: lowercase
  `new | edit | cancel` payload canon plus the `calendar_digest` action (routes to
  Calendar, re-syncs on foreground), and the subscription DTO now carries `locale`/
  `timezone` read through effective accessors, with language- and timezone-change
  re-registration triggers (ADRs 027/028, firebase.md).

## 2026-08-07

- Established Home · Calendar · Settings as the mobile tab hierarchy, with a nested
  Settings Stack, feature-owned grouped destination hub, derived held-calendar
  summary, and temporary `/profile` compatibility redirect (ADR 034).

## 2026-09-22 — Tiny and malformed Calendar events

- Calendar local reads now retain equal-endpoint timed points with exact half-open point membership,
  isolate malformed required rows, and normalize optional content without persisted-row mutation.
- The owned timeline separates duration-faithful point/short visuals from clamped platform-minimum event
  targets, keeps one semantic button, and resolves localized missing titles plus contrast-safe imported
  colors at presentation time.
- Focused host proof covers pure policies, privacy-safe aggregate diagnostics, consumers and renderer
  ownership; final native accessibility/device acceptance remains T28.
