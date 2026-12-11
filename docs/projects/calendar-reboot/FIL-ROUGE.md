# Calendar & Agenda Reboot — Fil Rouge

> Living flight-log maintained across iterations. Updated after every loop.
> Rules of engagement: iterate fast on real devices/emulators, delete dead complexity freely, breaking `main` / legacy tests temporarily while replacing foundations is explicitly allowed, don't wait on slow CI, raise any tooling/env friction immediately.
> **WSL Golden Rules:** Never run local full `pnpm test` (always `--runInBand` or `--maxWorkers=2`), never run QEMU Android Emulator simultaneously with Gradle CMake C++ builds, cap Gradle (`CMAKE_BUILD_PARALLEL_LEVEL=4 --max-workers=4 -Xmx4g -PreactNativeArchitectures=x86_64 --build-cache`), ALWAYS export `ANDROID_HOME=/home/samuel/Android/Sdk` (+ `mobile/android/local.properties`), ALWAYS pass `-Pkotlin.compiler.execution.strategy=in-process` (Kotlin daemon deadlocks on WSL2!), and use a local ADB server port (`ANDROID_ADB_SERVER_PORT=5038` / unset `ADB_SERVER_SOCKET`) when Windows ADB hangs.

---

## 1. Current Goal & Active Loop

- **PR #603 (`09764ffa`) MERGED & LIVE-VERIFIED (`T10-Android` 4/4, `T10-iOS` 100%):** Fixed iOS Agenda MVCP clipping, Android post-rotation 8-column bug, spanning all-day bars, empty-week collapse, seamless Android FAB footer, 2-line narrow-tile cap, and `perf/lib/gestures.mjs` velocity (`18/18` → `20/20` perf tests).
- **First 5-Axis Adversarial Gemini Audit (at `09764ffa`)** found **3 Blockers, 18 Majors, 16 Minors** across all 5 axes. All 44 concrete items (plus Samuel's real iOS 26 Liquid Glass header overlap bug `IMG_0455.png` introduced by Wave 3C `#605`) are implemented, integrated, and locally verified on **`t3/calendar-audit-fixes-all`**:
  - **Brick A (`55c19b42`):** Pager `generationRef`/replay fixes, iOS 2-finger tap `onTouchesUp`/`onTouchesCancelled` + `AppState` `resetInteractionState()`, stabilized gestures + `pageWidthShared`, Android 96pt FAB clearance in resize & now-anchor, `movementOwnedRef` release, dedicated `scrollTargetOffset`, zero-dim layout guard, `preserveInitialVerticalOffset`, `panning` `moving` state, all-day activation guard.
  - **Brick B (`f97a478c`):** Elementary-region `planTargetConflicts` + conflict press feedback, light accent ≥ 3:1, mount-only frozen iOS `contentOffset`, `PagerSlotsContext` decoupling `<GestureDetector>` from `pages`, hoisted `HAIRLINE_WIDTH` + `liveScale = live ? pixelsPerHour : null`, `ChecklistProgressIndicator` line reservation + bounds + `maxFontSizeMultiplier={1.25}`, single `00:00` + visible `24:00` hairline, `accessibilityElementsHidden` on gutter/lines, `pressed` reset when `!committed`, pixel-snapped interval heights, increased-contrast borders, `NowIndicator` edge clamp.
  - **Brick C (`7784c1d6`):** Repacked `layoutAllDayLane` (`+N` never overlaps spanning bars), chronological reading order + day labels + 6pt outer `hitSlop`, `EventChooser` `supportedOrientations`, `CalendarAgendaPane` `ready` gate, Agenda multi-day/TZ `"Up next"` + VoiceOver label + `uses24HourClock`, preserved civil `focusedDayKey` across Week↔Day↔Agenda/TZ switches, reachable `Today` button + Agenda `scrollToToday()`, Agenda `CalendarHeaderTitle` compact/cap, `DayHeader` `flexWrap` + `CalendarScreenStatus` `inset={false}`.
  - **Brick D (`f361e773`):** `dayKeyToDate` midnight fall-back DST fold (`Atlantic/Azores`), SQLite indexed range queries + real `node:sqlite` `EXPLAIN QUERY PLAN` test proving `calendar_events_range_idx` & `personal_events_range_idx`, Home `TodayTimeline`/`selectors`/`upcoming-scroller` parity, UID trimming at sync ingest, contiguous chunk runs, Kotlin `AddChildView`/`RemoveChildViewAt` guards, `soak.mjs`/`run.mjs` fixes.
  - **iOS 26 Liquid Glass Header Overlap Fix (Samuel's `IMG_0455.png`):** `CalendarStackLayout` now uses `buildCompactRootScreenOptions` (`headerTransparent: true` on iOS + `iosHeaderBlurEffect()` so iOS 26 and iOS 18 behave identically), and `CalendarScreen` pads its root `<ThemedView>` by `useHeaderOverlapInset()`, keeping `OwnedCalendarDateHeader` cleanly below the Liquid Glass navigation bar with zero overlap!
- **Local verification:** `oxlint` 0/0, `oxfmt` clean, TS7 `typecheck` 0 errors in touched files, `react-compiler:check` 31/31 with 0 bail-outs, `test:perf` 20/20, 80/80 affected Jest suites (1,241 tests) + 3-timezone sweep (`Pacific/Kiritimati`, `Pacific/Pago_Pago`, `Atlantic/Azores`) 100% green!
- **Next immediate move:** Push PR → live dual-platform verification (`T11-iOS` on iPhone 17 Pro iOS 26.5 + `T11-Android` on API 35) → squash-merge to `main` → run **Second 5-Axis Adversarial Gemini Re-Audit** (must hit **0 Blockers / 0 Majors / 0 Minors**) → remove watchdog cron!

---

## 2. Landed & Verified

- **Audit completed** (5 parallel Gemini read-only subagents, 36 findings).
- **C8 (`#560`, `9f7cd055`) — MERGED & LIVE-VERIFIED (iOS & Android):** Zero vertical-scroll text shift on both OSes!
- **C9 (`#559`, `38d4840c`) — MERGED:** 3 SQLite indexes, duplicate-UID dedup, `commitSync`, chunked `readChecklistProgress` (500), fall-back DST geometry, `toZonedTime` fix, `calendarsRevision`, foreground re-sync.
- **C10 (`#562`, `4eb52896`) — MERGED & LIVE-VERIFIED:** Agenda civil days & navigable window, shared status banner, Week a11y, `CalendarFocusObserver` Swift/Kotlin hardening.
- **B5B (`#563`, `fd4666ae`) — MERGED & LIVE-VERIFIED (iOS & Android):** Dark-mode tile contrast on `#212225`, `TagBubble`, `EventChooser` hardening, personal-event delete `dismiss(2)`, `encodeURIComponent(uid)` routing.
- **B4A (`#567`, `ba836e22`) — MERGED:** Overnight timed splitting (<24h, `continuesBefore`/`continuesAfter`), ≥24h & `date-only` all-day lane projection (`PageColumnV1.allDayTiles`), DST sweep across 5 zones.
- **C17 (`#569`, `848e91e3`) — MERGED:** Fixed iOS `useFrameworks: "dynamic"` for RNFB 27 SPM.
- **B2 (`#573`, `c607d1ec`) — MERGED & LIVE-VERIFIED ON BOTH OSes (net −1,508 lines!):** UI-thread `Gesture.Pan` + 5 recycled `PagerSlot`s; 185–192 UI nodes on Week (down from 855).
- **B4B + B2-Tests (`#576`, `ff86908b`) — MERGED & LIVE-VERIFIED (`T6-iOS` 5/5, `T6-Android` 5/6):** All-Day strip UI, clean inner stripe, overnight square corners, Today `scrollToNow()`, Android FAB clearance, Agenda polish, 161/161 Calendar Jest tests green.
- **Direction-Cone Pan + Rapid Reversal Clamp + CI Fixes (`#578`, `2e167c11`) — MERGED & LIVE-VERIFIED (`T7-Android` 16/16 diagonals, `T8-iOS` 100% rapid reversals):** 0 Worklets warnings on both platforms.
- **Pager Test Macrotask Determinism (`#579`, `6d765759`) — MERGED & CI GREEN:** `holdUiThread()` makes `owned-calendar-pager.test.tsx` 100% deterministic across all timezones.
- **Spanning All-Day Bars, iOS Agenda MVCP Fix, Android Rotation Recovery & Perf Gestures (`#603`, `09764ffa`) — MERGED & LIVE-VERIFIED (`T10-Android`, `T10-iOS`):** Continuous multi-day spanning bars, 0-height empty-week collapse, Android 7-column post-rotation sync, iOS Agenda empty-list MVCP fix, 20/20 perf tests.

---

## 3. Tried & Dead Ends

- **`ReactHorizontalScrollView` (`snapToInterval` + `disableIntervalMomentum`) for Android P01 rapid chaining** (prior E02–E07): Failed across 6 trials including 2 direct `ReactHorizontalScrollView.java` patches. **Deleted & replaced by `Gesture.Pan` (`#573`).**
- **RNGH box `activeOffsetX([-10, 10])` + `failOffsetY([-18, 18])` on Android**: `PanGestureHandler.kt` checks `shouldFail()` before `shouldActivate()`, so coalesced frames on fast 30° diagonals hit `dy > 18dp` and fail even when `dx >> dy` (`5/8–6/8`). **Replaced by `.manualActivation(true)` direction cone (`#578`, `16/16`).**
- **`maintainVisibleContentPosition={{ minIndexForVisible: 0 }}` on empty `SectionList` (iOS Fabric)**: `VirtualizedList` bumps `minIndexForVisible` by `+1` for `ListHeaderComponent`, latching onto `ListFooterComponent` (`"Show more days"`) when `sections = []` and clipping newly added events above the viewport. **Gated on `sections.length > 0` (`dfff9482`).**
- **Relying solely on `Animated.ScrollView.onLayout` for `viewportWidth` on Android Fabric**: Missed secondary layout when `SafeAreaView` removed landscape cutout insets back to portrait, causing 8 columns. **Synced from outer `<View testID="owned-calendar-shell">` (`dfff9482`).**
- **Permanent 3-slice + counter-scaled `scaleY(S) × scaleY(1/S)` tiles at rest (`LiveTileVisual`)**: Caused vertical-scroll text shift, 855 views, ±406 settle churn, +88 MiB heap. **Deleted in `#560`.**
- **Running QEMU Android Emulator + unconstrained Gradle CMake + full parallel Jest concurrently in 31 GiB WSL2 (`T1`)**: Hit 16 GB RAM / load 50.3. **Solved by separating build & emulator + `--max-workers=4` + `--runInBand`.**
- **Kotlin Gradle daemon on WSL2**: Deadlocks inside `GradleCompilerRunner$Companion.getOrCreateClientFlagFile`. **Solved with `-Pkotlin.compiler.execution.strategy=in-process` (build dropped to 1m47s!).**
- **Windows ADB server socket in WSL2 (`ADB_SERVER_SOCKET`)**: Hangs `adb devices`. **Use `setsid adb -P 5038 server nodaemon`.**
- **iOS dev-client silent stale LAN bundle**: Always deep-link `timecalendar-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081` and verify `curl localhost:8081/json/list` before testing on MacBook Air Simulator.

---

## 4. Deliberately Broken / Stripped (Temporary)

- **None!** All Calendar tests + worklet contracts + perf tests are 100% green.

---

## 5. Next Candidates (Dynamic Backlog)

1. **Live-verify `t3/calendar-audit-fixes-all` (`T11-iOS` + `T11-Android`)** — especially iOS 26 header clearance (fixing `IMG_0455.png`), 2-finger tap unlock, rapid reversals, spanning bars/`+N`, conflict tap regions, `00:00`/`24:00` hairlines, and landscape→portrait recovery → squash-merge PR to `main`.
2. **Second 5-Axis Adversarial Gemini Re-Audit (Read-Only, 5 Parallel Subagents)** on merged `origin/main` — fix any remaining findings until **0 blockers / 0 majors / 0 minors**!
3. **Delete watchdog cron** and deliver final sign-off report.
4. *(Post-v4.0)* 3-Day view, iPad side-inspector, greedy overlap column expansion, prefill `selectedDate` on `+`, `firstWeekday` user setting.
