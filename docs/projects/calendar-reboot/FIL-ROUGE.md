# Calendar & Agenda Reboot — Fil Rouge

> Living flight-log maintained across iterations. Updated after every loop.
> Rules of engagement: iterate fast on real devices/emulators, delete dead complexity freely, breaking `main` / legacy tests temporarily while replacing foundations is explicitly allowed, don't wait on slow CI, raise any tooling/env friction immediately.
> **WSL Golden Rules:** Never run local full `pnpm test` (always `--runInBand` or `--maxWorkers=2`), never run QEMU Android Emulator simultaneously with Gradle CMake C++ builds, cap Gradle (`CMAKE_BUILD_PARALLEL_LEVEL=4 --max-workers=4 -Xmx4g -PreactNativeArchitectures=x86_64 --build-cache`), ALWAYS export `ANDROID_HOME=/home/samuel/Android/Sdk` (+ `mobile/android/local.properties`), ALWAYS pass `-Pkotlin.compiler.execution.strategy=in-process` (Kotlin daemon deadlocks on WSL2!), and use a local ADB server port (`ANDROID_ADB_SERVER_PORT=5038` / unset `ADB_SERVER_SOCKET`) when Windows ADB hangs.

---

## 1. Current Goal & Active Loop

- **T6 Dual-Platform Live Verification (on `origin/main` `ff86908b`) COMPLETED:**
  - **iPhone 17 Pro (iOS 26.5, `T6-iOS`) — 5/5 PASS:** 0 Worklets warnings/errors, Agenda no-calendar banner fixed, All-Day strip multi-day chips + 0-height collapse + `NowIndicator` over tiles + clean inner stripe corners, Today `scrollToNow()` (from 01:00 → 21:30), 30° diagonal + 5/5 rapid swipes + exact reversals.
  - **Android API 35 (`T6-Android`, real 1× 200ms springs, `animator_duration_scale=1`) — 5/6 PASS:** 0 Worklets warnings in fresh PID, **10/10** rapid left swipes with real 200ms springs, **net 0** reversals, `NowIndicator` cleanly over `"Bravo"` tile with 0 corner bump, Today `scrollToNow()` 2/2, FAB clearance at 11 PM verified visually. **1 remaining weak spot:** 30° diagonal swipes hit `5/8` and `6/8` (up from `3/8`).
- **Root cause found for Android 30° diagonal `5/8–6/8`:** RNGH `PanGestureHandler.kt` runs `shouldFail()` BEFORE `shouldActivate()`. With a box `failOffsetY([-18, 18])`, any coalesced 2-frame touch sample (`dy > 18dp`) fails the pan EVEN WHEN `dx` is >2× `dy`!
- **Active branch `t3/calendar-diagonal-and-polish`:**
  1. Replaced box `activeOffsetX`/`failOffsetY` with a **UI-thread direction cone via `.manualActivation(true)`** (`SLOP = 8pt`, `|dx| >= |dy| * 1.15` ≈ 41° cone) — **Android 30° diagonals jumped from `5/8–6/8` → `16/16` (100%!) with 0 vertical drift**, 10/10 rapid swipes, 3/3 reversals, 0 Worklets warnings!
  2. **Fixed rapid-reversal clamp bug caught by `T7-iOS` (30ms gaps):** when 3 rapid swipes outran the spring (`startPage < base - 1`), clamping `livePage` to `[base - 1, base + 1]` snapped `livePage` forward on a reversal and inverted the slow-drag sign in `onEnd`. Now clamps to `[Math.min(start, base) - 1, Math.max(start, base) + 1]` and measures commit distance directly from finger travel.
  3. Added Android `Layout.fabClearance` to `owned-calendar-zoom.ts` `contentHeight` so pinching near 11 PM never snaps up 96pt.
  4. Fixed two CI regressions on `main`: `calendar-screen.test.tsx:973` (`const pager =` dropped in #575) and `calendar-worklet-runtime.cjs` (`Layout.fabClearance` stub + removed dead `PAGE_WINDOW_RADIUS`).
- **Next immediate move:** Quick iOS 26.5 re-check of the 30ms rapid reversal chain → open & squash-merge PR to `main`!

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

---

## 3. Tried & Dead Ends

- **`ReactHorizontalScrollView` (`snapToInterval` + `disableIntervalMomentum`) for Android P01 rapid chaining** (prior E02–E07): Failed across 6 trials including 2 direct `ReactHorizontalScrollView.java` patches. **Deleted & replaced by `Gesture.Pan` (`#573`).**
- **RNGH box `activeOffsetX([-10, 10])` + `failOffsetY([-18, 18])` on Android**: `PanGestureHandler.kt` checks `shouldFail()` before `shouldActivate()`, so coalesced frames on fast 30° diagonals hit `dy > 18dp` and fail even when `dx >> dy` (`5/8–6/8`). **Replaced by `.manualActivation(true)` direction cone (`t3/calendar-diagonal-and-polish`).**
- **Permanent 3-slice + counter-scaled `scaleY(S) × scaleY(1/S)` tiles at rest (`LiveTileVisual`)**: Caused vertical-scroll text shift, 855 views, ±406 settle churn, +88 MiB heap. **Deleted in `#560`.**
- **Running QEMU Android Emulator + unconstrained Gradle CMake + full parallel Jest concurrently in 31 GiB WSL2 (`T1`)**: Hit 16 GB RAM / load 50.3. **Solved by separating build & emulator + `--max-workers=4` + `--runInBand`.**
- **Kotlin Gradle daemon on WSL2**: Deadlocks inside `GradleCompilerRunner$Companion.getOrCreateClientFlagFile`. **Solved with `-Pkotlin.compiler.execution.strategy=in-process` (build dropped to 1m47s!).**
- **Windows ADB server socket in WSL2 (`ADB_SERVER_SOCKET`)**: Hangs `adb devices`. **Use local ADB server on port 5038.**
- **iOS dev-client silent stale LAN bundle**: Always deep-link `timecalendar-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081` and verify `curl localhost:8081/json/list` before testing on MacBook Air Simulator.

---

## 4. Deliberately Broken / Stripped (Temporary)

- **None!** All Calendar tests (`161/161` + `calendar-pinch-worklets.contract.test.ts` 13/13) are green!

---

## 5. Next Candidates (Dynamic Backlog)

1. **Live-verify `t3/calendar-diagonal-and-polish` on Android API 35 & iOS 26.5** (confirm 8/8 30° diagonals, crisp 8pt vertical scroll, tile taps, rapid 10/10, and pinch near 11 PM) → squash-merge PR to `main`.
2. **Fix `mobile/perf/lib/gestures.mjs`** (`0.0 px/s` release velocity bug) + hardware VoiceOver / TalkBack pass on physical devices.
3. *(Post-v4.0)* 3-Day view, iPad side-inspector, greedy overlap column expansion, 12h clock parity in Agenda/Details, prefill `selectedDate` on `+`, `firstWeekday` user setting.
