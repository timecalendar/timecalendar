# Calendar & Agenda Reboot — Fil Rouge

> Living flight-log maintained across iterations. Updated after every loop.
> Rules of engagement: iterate fast on real devices/emulators, delete dead complexity freely, breaking `main` / legacy tests temporarily while replacing foundations is explicitly allowed, don't wait on slow CI, raise any tooling/env friction immediately.
> **WSL Golden Rules:** Never run local full `pnpm test` (always `--runInBand` or `--maxWorkers=2`), never run QEMU Android Emulator simultaneously with Gradle CMake C++ builds, cap Gradle (`CMAKE_BUILD_PARALLEL_LEVEL=4 --max-workers=4 -Xmx4g -PreactNativeArchitectures=x86_64 --build-cache`), ALWAYS export `ANDROID_HOME=/home/samuel/Android/Sdk` (+ `mobile/android/local.properties`), ALWAYS pass `-Pkotlin.compiler.execution.strategy=in-process` (Kotlin daemon deadlocks on WSL2!), and use a local ADB server port (`ANDROID_ADB_SERVER_PORT=5038` / unset `ADB_SERVER_SOCKET`) when Windows ADB hangs.

---

## 1. Current Goal & Active Loop

- **PR #578 (`2e167c11`) + PR #579 (`6d765759`) MERGED & 100% CI GREEN ON `main` (`8c47f4d3`):**
  - Direction-cone `.manualActivation(true)` (`SLOP = 8pt`, `|dx| >= |dy| * 1.15`) delivered **16/16 (100%)** Android 30° diagonals with 0 vertical drift (`T7-Android`).
  - Rapid-reversal clamp fix delivered exact `3L, 2R → +1` and `3R, 2L, 4R, 1L → -4` at 125ms spacing on iPhone 17 Pro iOS 26.5 (`T8-iOS`).
  - Fixed `owned-calendar-pager.test.tsx:526` `scheduleOnUI` macrotask race via `holdUiThread()` (20/20 across `Pacific/Kiritimati`, `Pacific/Pago_Pago`, `UTC`).
- **Active branch `t3/calendar-perf-gestures-and-showcase` (`dfff9482`):**
  1. **Fixed `mobile/perf/lib/gestures.mjs`** (`0.0 px/s` release-velocity bug from `easeOut`/`easeInOut` + 8ms pre-lift stall → `flickEase` + 1ms lift) + new `mobile/perf/gestures.test.mjs` (`18/18` perf tests green).
  2. **Added dev-only `?accessibilityProbe=dense-timetable` showcase fixture** (4-way overlap across color extremes, 4 stacked all-day events + 3-day span + `≥24h` timed all-day + `<24h` overnight split + 11 PM seminar).
  3. **Fixed iOS Agenda MVCP clipping (`CI mobile E2E 02-personal-event`):** `maintainVisibleContentPosition` disabled when `sections.length === 0` so newly added events aren't scrolled off the top of the viewport.
  4. **Fixed Android 8-column post-rotation layout bug (caught by `T9-Android`):** added `onShellWidthChange` on `<View testID="owned-calendar-shell">` so `pageWidth` always resizes even when Android Fabric's `Animated.ScrollView` drops a secondary `onLayout` after `SafeAreaView` removes landscape cutout insets.
  5. **Upgraded All-Day strip & visual polish:** true continuous multi-day spanning bars (`layoutAllDayLane`), 0-height collapse at rest on empty weeks (mounted height preserved mid-swipe), seamless Android grid-tinted FAB clearance row below midnight, and 2-line cap on narrow (`<36pt`) overlap tiles.
  6. **Live-verified 4/4 on Android API 35 (`T10-Android`)** — spanning bars, 7-column landscape→portrait recovery, 0-height empty-week collapse, seamless FAB footer, 0 Metro Worklets warnings.
- **Next immediate move:** Wait for `T10-iOS` on `dfff9482` (confirming iOS Agenda MVCP fix + dense spanning bars on iPhone 17 Pro) → merge PR to `main` → run **full adversarial Gemini audit** (zero blockers, zero majors, zero minors bar!) → remove watchdog cron!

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

1. **Complete `T10-iOS` on `dfff9482`** (iOS Agenda MVCP fix + dense spanning bars + dark palette + empty-week collapse) → squash-merge PR to `main`.
2. **Full Adversarial Gemini Audit (Read-Only, 5 Parallel Subagents)** across all Calendar & Agenda code on `main` (performance, fluidity, gestures, data/DST/SQLite, UI/UX, design, accessibility) — fix EVERY blocker, major, and minor found until the adversarial re-check reports **0 blockers / 0 majors / 0 minors**!
3. **Delete watchdog cron** and deliver final sign-off report.
4. *(Post-v4.0)* 3-Day view, iPad side-inspector, greedy overlap column expansion, 12h clock parity in Agenda/Details, prefill `selectedDate` on `+`, `firstWeekday` user setting.
