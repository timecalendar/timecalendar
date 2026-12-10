# Calendar & Agenda Reboot — Fil Rouge

> Living flight-log maintained across iterations. Updated after every loop.
> Rules of engagement: iterate fast on real devices/emulators, delete dead complexity freely, breaking `main` / legacy tests temporarily while replacing foundations is explicitly allowed, don't wait on slow CI, raise any tooling/env friction immediately.
> **WSL Golden Rules:** Never run local full `pnpm test` (always `--runInBand` or `--maxWorkers=2`), never run QEMU Android Emulator simultaneously with Gradle CMake C++ builds, cap Gradle (`CMAKE_BUILD_PARALLEL_LEVEL=4 --max-workers=4 -Xmx4g -PreactNativeArchitectures=x86_64 --build-cache`), ALWAYS export `ANDROID_HOME=/home/samuel/Android/Sdk` (+ `mobile/android/local.properties`), and ALWAYS pass `-Pkotlin.compiler.execution.strategy=in-process` (Kotlin daemon deadlocks on stale flag-file locks in WSL2!).

---

## 1. Current Goal & Active Loop

- **Worktree state (`t3/audit-calendar-agenda`):** Synced to `origin/main` (`3c2910af`: C8 `#560` + C9 `#559` + `#561` keyboard-controller) + **B2 `Gesture.Pan` pager spike** (`d6d55def`) applied cleanly + review fixes (`step()` atomic `c.center + direction`, `EventSurfaceContext` around `ChecklistProgressIndicator`). `tsc --noEmit` + `react-compiler:check` (26/26, 0 bail-outs) GREEN.
- **Active right now:**
  1. **Android `x86_64` Debug APK Build (capped 4 workers, 4 GB JVM, emulator OFF)** → caching `/tmp/timecalendar-debug-x86_64.apk`. As soon as it finishes, we boot `timecalendar_notifications_api35` (and save snapshot) and test **C8 + C9 + C10 + B5B + B2 (`Gesture.Pan`) LIVE**!
  2. **[T3C] Cold iOS Simulator Dev Client Build & Smoke** (`Claude Sonnet 5.5` on `MacBook Air de Samuel`): Running on `origin/main` (`4eb52896`, including C10 `#562` Swift focus-observer + `#561` keyboard-controller) targeting iPhone 17 Pro (`82D1D96E-B026-4DBF-89BA-38B351A295FC`). Once built once, all JS iterations reload via Metro. *(Running)*

---

## 2. Landed & Reviewed

- **B4A (`#567`) — REVIEWED & MERGED:**
  - Overnight timed events (< 24h) split across display-zone midnight (`source:uid:YYYY-MM-DD`, `continuesBefore`/`continuesAfter`); ≥ 24h cross-midnight timed events and `date-only` all-day events (by floating civil day `[startDay, endDay)`) projected onto `PageColumnV1.allDayTiles`. DST-crossing segments guaranteed `endMinute > startMinute`. Verified `tsc --noEmit`, ESLint, `react-compiler:check`, and 120 Jest tests (`--runInBand`).
- **B5B (`#563`) — REVIEWED, FIXED & MERGED:**
  - Dark-mode tile contrast composited over `#212225` (`1.35:1` separation + `4.5:1` / `7:1` text + `3:1` stripe), `TagBubble` contrast via `resolveEventAppearance`, `EventChooser` modal hardening (`maxWidth: 440`, `maxHeight: 80%`, `ScrollView`, tappable `theme.scrim` backdrop, press feedback, reduced motion), personal-event delete `router.dismiss(2)` from Event Details, `encodeURIComponent(uid)` in `eventRoute` with real Expo Router round-trip test. Fixed 1-line TS cast in `owned-calendar-chooser.test.tsx`; 1,329 tests + `tsc` + `eslint` + `react-compiler:check` green.
- **C10 (`#562`, `4eb52896`) — MERGED:** Agenda civil days & navigable window, shared calendar status banner, Week a11y, `CalendarFocusObserver` Swift/Kotlin hardening.

- **Audit completed** (5 parallel Gemini read-only subagents, 36 findings).
- **C8 (`#560`, `9f7cd055`) — MERGED & REVIEWED:**
  - Killed `LiveTileVisual` 3-slice + permanent `scaleY(S) × scaleY(1/S)` (primary root cause of vertical-scroll text shift) and `StaticCalendarTile ↔ TimedCalendarTile` teardown/remount storm.
  - Unified `CalendarTileVisual` with real `top`/`height`, `includeFontPadding: false`, `maxFontSizeMultiplier: 1.25`, `numberOfLines`, `ellipsizeMode: "tail"`, `MIN_TILE_WIDTH`, pressed opacity.
  - Moved `verticalOffset` to ref; fixed `GEOMETRY_EPSILON`, iOS mid-drag `contentInset` jump, double-pinch tap lockup, `verticalCallbacksBlocked` latch, and `opacity: 0` `force-reveal` fallback.
  - *Review catch fixed locally:* Added `EventSurfaceContext` provider around `ChecklistProgressIndicator` in `TileContent`.
  - *To verify live:* Pinch smoothness on Android now that `CalendarTileVisual` animates Yoga `top`/`height` during pinch.
- **C9 (`#559`, `38d4840c`) — MERGED & REVIEWED:**
  - Added 3 missing SQLite indexes (`0006_groovy_terror.sql`), fixed duplicate-UID PK crash (`dedupeByUid`), fixed mid-sync deleted-calendar resurrection (`commitSync`), fixed `>999` SQL variables crash (`PROGRESS_UID_CHUNK_SIZE = 500`).
  - Fixed fall-back DST negative/0px/occluded tiles (`endMinute` from duration + `projectedInterval`), `toZonedTime` device-TZ leak, midnight-gap DST, `calendarsRevision` cache key, `queuedFreshPass`, foreground re-sync.
- **B2 Spike (`t3/reanimated-calendar-pager` at `d6d55def`) — BUILT & REVIEWED (net −1,508 lines!):**
  - Replaced 879-line `HorizontalScrollView` pager with 3 clean files: `owned-calendar-pager.ts` (217 l.), `owned-calendar-pager-gesture.ts` (102 l.), `owned-calendar-pager-slot.tsx` (68 l.).
  - Every page & header slot reads the same `livePage` `SharedValue` (`translateX = (index - livePage) * pageWidth`) — zero 521-slot canvas, zero rebase, zero `probeRef`, zero `opacity: 0` hide gate.
  - *Review catch fixed locally:* Fixed `step()` stale `state.settled` closure → atomic `c.center + direction`.
  - *To verify live on Android & iOS:* Vertical vs horizontal `blocksExternalGesture(nativeScrollGesture)` feel, 30° diagonal swipes, event tile taps through `GestureDetector`, 2-finger pinch handoff, rapid 20x chaining & reversals.

---

## 3. Tried & Dead Ends

- **`ReactHorizontalScrollView` (`snapToInterval` + `disableIntervalMomentum`) for Android P01 rapid chaining** (prior E02–E07): Failed across 6 trials including 2 direct `ReactHorizontalScrollView.java` patches. **Deleted in B2 spike.**
- **Permanent 3-slice + counter-scaled `scaleY(S) × scaleY(1/S)` tiles at rest (`LiveTileVisual`)**: Caused vertical-scroll text shift, 855 views, ±406 settle churn, +88 MiB heap. **Deleted in `#560`.**
- **Running QEMU Android Emulator + unconstrained Gradle CMake + full parallel Jest concurrently in 31 GiB WSL2 (`T1`)**: Hit 16 GB RAM / load 50.3 and hung QEMU + killed CMake. **Always build APK with emulator OFF and capped workers, then boot emulator separately; always run Jest `--runInBand` or `--maxWorkers=2`.**

---

## 4. Deliberately Broken / Stripped (Temporary)

- **On combined B2 branch:** Legacy `owned-calendar-pager*.test.tsx` tests deleted; `owned-calendar-shell.test.tsx` & `calendar-owned-shell.contract.test.ts` still target old ScrollView events and will be rewritten once `Gesture.Pan` is proven live on Android + iOS.

---

## 5. Next Candidates (Dynamic Backlog)

1. **Live Android API 35 Emulator test of C8 + C9 + B2 (`Gesture.Pan`)** (as soon as APK finishes) → inspect screenshots, vertical scroll text shift, horizontal rapid swipes, vertical vs pan feel, pinch FPS!
2. **Cold iOS Simulator build + live test on `MacBook Air de Samuel`** (as soon as C10 `#562` merges).
3. **Brick 4 — All-Day strip + overnight/multi-day timed event splitting** on Day/Week timeline (after C10 + B2 land so zero header/shell conflicts).
4. **Remaining polish:** Today button calling `scrollToNow()`, Android FAB bottom clearance on `OwnedCalendarCanvas`, fix `mobile/perf/lib/gestures.mjs` (`0.0 px/s` release bug), hardware VoiceOver/TalkBack pass, and lean test rewrite for final pager.
