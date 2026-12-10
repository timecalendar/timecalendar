# Calendar & Agenda Reboot — Fil Rouge

> Living flight-log maintained across iterations. Updated after every loop.
> Rules of engagement: iterate fast on real devices/emulators, delete dead complexity freely, breaking `main` / legacy tests temporarily while replacing foundations is explicitly allowed, don't wait on slow CI, raise any tooling/env friction immediately.
> **WSL Golden Rules:** Never run local full `pnpm test` (always `--runInBand` or `--maxWorkers=2`), never run QEMU Android Emulator simultaneously with Gradle CMake C++ builds, cap Gradle (`CMAKE_BUILD_PARALLEL_LEVEL=4 --max-workers=4 -Xmx4g -PreactNativeArchitectures=x86_64 --build-cache`), ALWAYS export `ANDROID_HOME=/home/samuel/Android/Sdk` (+ `mobile/android/local.properties`), ALWAYS pass `-Pkotlin.compiler.execution.strategy=in-process` (Kotlin daemon deadlocks on WSL2!), and use a local ADB server port (e.g. `ANDROID_ADB_SERVER_PORT=5038` / unset `ADB_SERVER_SOCKET`) when Windows ADB hangs.

---

## 1. Current Goal & Active Loop

- **MILESTONE HIT — `Gesture.Pan` Horizontal Pager PROVEN LIVE on BOTH iOS 26.5 Simulator AND Android API 35 Emulator!**
- **Landing `t3/calendar-pan-pager` onto `main` now** (with 3 live-testing fixes baked in: Worklets `Date` closure fix, `FAIL_Y = 18` for 30° diagonal swipes, `NowIndicator` rendered above tiles, plus `EventSurfaceContext` on `ChecklistProgressIndicator` and `theme.actionText` for Today light weekday).
- **Launching immediately after merge to `main`:**
  1. **`[B4B]` All-Day Strip UI + Overnight Continuation Ends + Today `scrollToNow()` + Android FAB Clearance + Agenda No-Calendar Overlap Fix** (`Claude Opus 5.5 medium`).
  2. **`[B2-Tests]` Rewrite `owned-calendar-shell.test.tsx` & `calendar-owned-shell.contract.test.ts` for `Gesture.Pan` + delete dead `page-window.ts` rebase code** (`Claude Opus 5.5 medium`) to restore 100% green CI.
  3. **Live Android re-test with `animator_duration_scale=1`** (`Claude Sonnet 5.5`) verifying real 200ms springs under rapid chaining, 0 Worklets `Date` warnings, deterministic 30° diagonals, and the new All-Day strip!

---

## 2. Landed & Verified

- **Audit completed** (5 parallel Gemini read-only subagents, 36 findings).
- **C8 (`#560`, `9f7cd055`) — MERGED & LIVE-VERIFIED (iOS & Android):** Zero vertical-scroll text shift on both iOS 26.5 and Android API 35!
- **C9 (`#559`, `38d4840c`) — MERGED:** 3 SQLite indexes, duplicate-UID dedup, `commitSync`, chunked `readChecklistProgress` (500), fall-back DST geometry, `toZonedTime` fix, `calendarsRevision`, foreground re-sync.
- **C10 (`#562`, `4eb52896`) — MERGED & LIVE-VERIFIED:** Agenda civil days & navigable window, shared status banner, Week a11y, `CalendarFocusObserver` Swift/Kotlin hardening.
- **B5B (`#563`, `fd4666ae`) — MERGED & LIVE-VERIFIED (iOS & Android):** Dark-mode tile contrast on `#212225` (verified visually on screenshots!), `TagBubble`, `EventChooser` hardening, personal-event delete `dismiss(2)` (verified live on both OSes!), `encodeURIComponent(uid)` routing.
- **B4A (`#567`, `ba836e22`) — MERGED:** Overnight timed splitting (<24h, `continuesBefore`/`continuesAfter`), ≥24h & `date-only` all-day lane projection (`PageColumnV1.allDayTiles`), DST sweep across 5 zones.
- **C17 (`#569`, `848e91e3`) — MERGED:** Fixed iOS `useFrameworks: "dynamic"` for RNFB 27 SPM (caught by our `T3C` iOS Simulator build!).
- **B2 (`t3/calendar-pan-pager`) — LIVE-VERIFIED ON BOTH OSes (net −1,508 lines!):**
  - **iPhone 17 Pro (iOS 26.5, `T4B`):** Smooth vertical scroll (0 text shift), 5/5 rapid left swipes (~160ms apart), exact reversals, Day-mode 3/3 swipes, clean Day↔Week↔Agenda switches, tile tap + edit/delete, dark mode contrast pass. Old `WorkletEventHandler / NativeGesture` warning GONE.
  - **Android API 35 (`T5`, `/tmp/timecalendar-debug-x86_64.apk` built in 1m47s):** **10/10** rapid left swipes, **10/10** zero-sleep burst, **22/22** right swipes back, **net 0** reversals, smooth vertical scroll (crisp text, 0 shift), clean mode switches, tile tap + delete pass, dark mode contrast pass, **185–192 UI nodes** on Week (down from 855 peak!).
  - **3 live-testing catches fixed before merge:**
    1. `[Worklets] Cannot copy value of type Date` (`owned-calendar-page.tsx:502`): destructured `shape, startMinute, endMinute` before `useAnimatedStyle` so `tile.startsAt`/`endsAt` never enter worklet closure.
    2. 30° diagonal swipe flakiness (`3/8` on Android): widened `FAIL_Y` from `10` → `18` (`ACTIVE_X = 10`, ~1.8:1 ratio).
    3. `NowIndicator` peeking as a 2px pink nub behind tiles: moved `NowIndicator` layer above `tileColumns`.

---

## 3. Tried & Dead Ends

- **`ReactHorizontalScrollView` (`snapToInterval` + `disableIntervalMomentum`) for Android P01 rapid chaining** (prior E02–E07): Failed across 6 trials including 2 direct `ReactHorizontalScrollView.java` patches. **Deleted & replaced by `Gesture.Pan`.**
- **Permanent 3-slice + counter-scaled `scaleY(S) × scaleY(1/S)` tiles at rest (`LiveTileVisual`)**: Caused vertical-scroll text shift, 855 views, ±406 settle churn, +88 MiB heap. **Deleted in `#560`.**
- **Running QEMU Android Emulator + unconstrained Gradle CMake + full parallel Jest concurrently in 31 GiB WSL2 (`T1`)**: Hit 16 GB RAM / load 50.3. **Solved by separating build & emulator + `--max-workers=4` + `--runInBand`.**
- **Kotlin Gradle daemon on WSL2**: Deadlocks inside `GradleCompilerRunner$Companion.getOrCreateClientFlagFile`. **Solved with `-Pkotlin.compiler.execution.strategy=in-process` (build dropped to 1m47s!).**
- **Windows ADB server socket in WSL2 (`ADB_SERVER_SOCKET`)**: Hangs `adb devices`. **Use local ADB server on port 5038.**

---

## 4. Deliberately Broken / Stripped (Temporary)

- Legacy `owned-calendar-pager*.test.tsx` tests deleted; `owned-calendar-shell.test.tsx` & `calendar-owned-shell.contract.test.ts` still drive the old ScrollView API → being rewritten right now in `[B2-Tests]`.

---

## 5. Next Candidates (Dynamic Backlog)

1. **`[B4B]`**: Render `column.allDayTiles` strip in `OwnedCalendarDateHeader`, square off `continuesBefore`/`continuesAfter` tile corners, wire Today button `scrollToNow()`, add Android FAB bottom clearance on `OwnedCalendarCanvas`, fix Agenda no-calendar banner spacing (`T4B` catch), fix tile miter corner (`borderLeftWidth: 3` + `borderRadius: 2` → inner stripe view).
2. **`[B2-Tests]`**: Rewrite `owned-calendar-shell.test.tsx` + `calendar-owned-shell.contract.test.ts` for `Gesture.Pan` + clean up dead `page-window.ts` rebase code.
3. **Live Android (`animator_duration_scale=1`) + iOS re-verification** of `B4B` + real 200ms spring chaining + pinch FPS + 0 Worklets warnings + 30° diagonals (`8/8`).
4. **Fix `mobile/perf/lib/gestures.mjs`** (`0.0 px/s` release velocity bug) + hardware VoiceOver / TalkBack pass.
