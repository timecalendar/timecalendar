# Calendar & Agenda Reboot — Fil Rouge

> Living flight-log maintained across iterations. Updated after every loop.
> Rules of engagement: iterate fast on real devices/emulators, delete dead complexity freely, breaking `main` / legacy tests temporarily while replacing foundations is explicitly allowed, don't wait on slow CI, raise any tooling/env friction immediately.
> **WSL Golden Rules:** Never run local full `pnpm test` (always `--runInBand` or `--maxWorkers=2`), never run QEMU Android Emulator simultaneously with Gradle CMake C++ builds, cap Gradle (`CMAKE_BUILD_PARALLEL_LEVEL=4 --max-workers=4 -Xmx4g -PreactNativeArchitectures=x86_64 --build-cache`), ALWAYS export `ANDROID_HOME=/home/samuel/Android/Sdk` (+ `mobile/android/local.properties`), ALWAYS pass `-Pkotlin.compiler.execution.strategy=in-process` (Kotlin daemon deadlocks on WSL2!), and use a local ADB server port (`ANDROID_ADB_SERVER_PORT=5038` / unset `ADB_SERVER_SOCKET`) when Windows ADB hangs.

---

## 1. Current Goal & Active Loop

- **ALL 6 CALENDAR REBOOT BRICKS BUILT, REVIEWED & 161/161 TESTS GREEN!**
- **Landing combined PR (`t3/calendar-parity-and-tests`) onto `main` now:** Brick 4B (All-Day Strip UI, overnight square corners, clean inner stripe view, Today `scrollToNow()`, Android FAB clearance, Agenda live `now` + scrollable iPad gutters + iOS automatic insets + non-shrinking status banner) + B2-Tests (all 161 Calendar Jest tests rewritten for `Gesture.Pan`, post-unmount settlement leak fixed, mid-drag focus-remembering guard fixed, dead `page-window.ts` rebase code deleted).
- **Next immediate move once merged:**
  - Run **final dual-platform live verification pass** on **Android API 35 (with `animator_duration_scale=1` for real 200ms springs!)** + **iPhone 17 Pro iOS 26.5 Simulator** checking:
    1. 0 `[Worklets] Cannot copy value of type Date` warnings on BOTH OSes.
    2. Real 200ms spring rapid chaining (10/10) + 30° diagonal swipes (with `FAIL_Y = 18`).
    3. All-Day strip rendering + `+N` chooser + overnight square corners + `NowIndicator` cleanly above tiles.
    4. Today `scrollToNow()` + Agenda no-calendar layout + live `now` + dark mode.

---

## 2. Landed & Verified

- **Audit completed** (5 parallel Gemini read-only subagents, 36 findings).
- **C8 (`#560`, `9f7cd055`) — MERGED & LIVE-VERIFIED (iOS & Android):** Zero vertical-scroll text shift on both OSes!
- **C9 (`#559`, `38d4840c`) — MERGED:** 3 SQLite indexes, duplicate-UID dedup, `commitSync`, chunked `readChecklistProgress` (500), fall-back DST geometry, `toZonedTime` fix, `calendarsRevision`, foreground re-sync.
- **C10 (`#562`, `4eb52896`) — MERGED & LIVE-VERIFIED:** Agenda civil days & navigable window, shared status banner, Week a11y, `CalendarFocusObserver` Swift/Kotlin hardening.
- **B5B (`#563`, `fd4666ae`) — MERGED & LIVE-VERIFIED (iOS & Android):** Dark-mode tile contrast on `#212225`, `TagBubble`, `EventChooser` hardening, personal-event delete `dismiss(2)`, `encodeURIComponent(uid)` routing.
- **B4A (`#567`, `ba836e22`) — MERGED:** Overnight timed splitting (<24h, `continuesBefore`/`continuesAfter`), ≥24h & `date-only` all-day lane projection (`PageColumnV1.allDayTiles`), DST sweep across 5 zones.
- **C17 (`#569`, `848e91e3`) — MERGED:** Fixed iOS `useFrameworks: "dynamic"` for RNFB 27 SPM.
- **B2 (`#573`, `c607d1ec`) — MERGED & LIVE-VERIFIED ON BOTH OSes (net −1,508 lines!):**
  - **iPhone 17 Pro (iOS 26.5, `T4B`):** Smooth vertical scroll (0 text shift), 5/5 rapid left swipes, exact reversals, Day-mode 3/3, clean mode switches, tile tap + delete pass, dark mode pass.
  - **Android API 35 (`T5`, APK built in 1m47s):** 10/10 rapid left swipes, 10/10 zero-sleep burst, 22/22 back, net 0 reversals, smooth vertical scroll (0 text shift), 185–192 UI nodes (down from 855 peak).
  - Live catches fixed in `#573`: `[Worklets] Date` closure destructuring, `FAIL_Y = 18` diagonal slop, `NowIndicator` above `tileColumns`.
- **B4B + B2-Tests (`t3/calendar-parity-and-tests`) — VERIFIED (161/161 Jest tests, 0 `tsc` errors, 28/28 React Compiler, 0 ESLint warnings):** Merging to `main` now.

---

## 3. Tried & Dead Ends

- **`ReactHorizontalScrollView` (`snapToInterval` + `disableIntervalMomentum`) for Android P01 rapid chaining** (prior E02–E07): Failed across 6 trials including 2 direct `ReactHorizontalScrollView.java` patches. **Deleted & replaced by `Gesture.Pan` (`#573`).**
- **Permanent 3-slice + counter-scaled `scaleY(S) × scaleY(1/S)` tiles at rest (`LiveTileVisual`)**: Caused vertical-scroll text shift, 855 views, ±406 settle churn, +88 MiB heap. **Deleted in `#560`.**
- **Running QEMU Android Emulator + unconstrained Gradle CMake + full parallel Jest concurrently in 31 GiB WSL2 (`T1`)**: Hit 16 GB RAM / load 50.3. **Solved by separating build & emulator + `--max-workers=4` + `--runInBand`.**
- **Kotlin Gradle daemon on WSL2**: Deadlocks inside `GradleCompilerRunner$Companion.getOrCreateClientFlagFile`. **Solved with `-Pkotlin.compiler.execution.strategy=in-process` (build dropped to 1m47s!).**
- **Windows ADB server socket in WSL2 (`ADB_SERVER_SOCKET`)**: Hangs `adb devices`. **Use local ADB server on port 5038.**

---

## 4. Deliberately Broken / Stripped (Temporary)

- **None!** All Calendar tests (`161/161`) are green again on `Gesture.Pan`!

---

## 5. Next Candidates (Dynamic Backlog)

1. **Final Dual-Platform Live Verification Pass** — Android API 35 (`animator_duration_scale=1` real 200ms springs!) + iPhone 17 Pro iOS 26.5 Simulator checking: 0 Worklets warnings, 30° diagonals (`FAIL_Y = 18`), All-Day strip + `+N` chooser, `NowIndicator` over tiles, Today `scrollToNow()`, Agenda no-calendar spacing, and pinch smoothness!
2. **Fix `mobile/perf/lib/gestures.mjs`** (`0.0 px/s` release velocity bug) + hardware VoiceOver / TalkBack pass on physical devices.
3. *(Post-v4.0)* 3-Day view, iPad side-inspector, greedy overlap column expansion, 12h clock parity in Agenda/Details, prefill `selectedDate` on `+`, `firstWeekday` user setting.
