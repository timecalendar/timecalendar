# Reproducible iOS Website Screenshots

TimeCalendar's website (`/`, `/about`, `/universites/$seoSlug`) displays real TimeCalendar 4 iOS screenshots across both locales (**FR**, **EN**) and both appearances (**Light**, **Dark**).

All 12 captures are driven by a deterministic, dev-only Computer Science mock dataset and a single macOS script so the entire matrix can be regenerated cleanly whenever the mobile UI changes.

## Captured Matrix (12 PNGs)

Default output directory: `web/src/modules/home/assets/screenshots/`

| Screen | French Light | French Dark | English Light | English Dark |
| --- | --- | --- | --- | --- |
| Home | `fr-home.png` | `fr-home-dark.png` | `en-home.png` | `en-home-dark.png` |
| Calendar (5-day week) | `fr-calendar.png` | `fr-calendar-dark.png` | `en-calendar.png` | `en-calendar-dark.png` |
| Tasks & Exams | `fr-tasks.png` | `fr-tasks-dark.png` | `en-tasks.png` | `en-tasks-dark.png` |

Default device: **iPhone 18 Pro** (6.3", `1206 × 2622 @3x`). If the installed Xcode runtime does not yet support iPhone 18 Pro (for example, iOS 26.5 requires iOS 27+ for iPhone 18), the capture script automatically falls back to the newest compatible Pro simulator (**iPhone 17 Pro**, which shares identical `1206 × 2622 @3x` display geometry and status bar chrome).

## Mock Dataset & Frozen Clock

Defined in [`mobile/src/features/developer/data/screenshot-fixture.ts`](../mobile/src/features/developer/data/screenshot-fixture.ts) and seeded via [`mobile/src/features/developer/data/screenshot-seed.ts`](../mobile/src/features/developer/data/screenshot-seed.ts):

- **Frozen instant:** Wednesday, October 14, 2026 at **09:41** (`Europe/Paris`, `2026-10-14T07:41:00.000Z`), matching the iOS `9:41` status bar override so the live-time indicator and class progress stay identical on every run.
- **Schedule:** Balanced Mon–Fri Computer Science / Engineering week (`showWeekends = false`, 24-hour clock) using TimeCalendar's official `SUBJECT_PALETTE` colors (Algorithms, Databases, Linear Algebra, UX Design, Networks, Operating Systems, Software Project) with clean amphitheater/room/lab labels.
- **Tasks & Exams:** 6 open tasks across *Today*, *This week*, and *Later*, 2 completed tasks, and 3 upcoming exam countdowns (`2d`, `6d`, `9d`).
- **Production safety:** The deep-link route (`timecalendar-dev://dev-screenshot`), clock override (`mobile/src/config/screenshot-mode.ts`), and sync short-circuit are strictly gated on `isDevVariant()` and completely inert in production builds.

## How to Re-run

Run on macOS with Xcode installed (from the repo root):

```bash
# First run (prebuilds + compiles Release iphonesimulator dev variant + captures all 12 PNGs)
./mobile/scripts/capture-website-screenshots.sh --build

# Fast re-run reusing the already-built/installed simulator app
./mobile/scripts/capture-website-screenshots.sh
```

Useful options:

```bash
# Capture on a different iPhone size (e.g., 6.9" for App Store assets)
./mobile/scripts/capture-website-screenshots.sh --device "iPhone 18 Pro Max" --out /tmp/ios-promax-shots

# Pass a prebuilt .app bundle or specific simulator UDID
./mobile/scripts/capture-website-screenshots.sh --app mobile/ios/build/Build/Products/Release-iphonesimulator/TimeCalendarDev.app
./mobile/scripts/capture-website-screenshots.sh --udid <SIMULATOR_UDID>

# Reset the simulator back to normal dev usage after capturing
./mobile/scripts/capture-website-screenshots.sh --reset
```

Manual deep-link usage (when inspecting a single screen in the simulator):

```bash
xcrun simctl openurl booted "timecalendar-dev://dev-screenshot?locale=fr&theme=dark&screen=home"
xcrun simctl openurl booted "timecalendar-dev://dev-screenshot?action=reset"
```

## Website Integration Checklist (after `t3/refresh-website-homepage` merges)

Once the website redesign PR lands on `main`, wire these iOS captures in `web/`:

1. Update `PhoneFrame.tsx` (`aspectRatio: "1206 / 2622"`, `width={1206}`, `height={2622}`) and `ScreenshotCrop.tsx` (`SHOT_W = 1206`, `SHOT_H = 2622`).
2. Adjust crop coordinates (`x`, `y`, `w`, `h`) in `WeekFeatureSectionUI.tsx`, `TodayAndAlertsSectionUI.tsx`, and `AboutBetaUI.tsx` to frame the iOS week grid and Today preview cleanly.
3. Pass `darkSrc` for all three screens in both FR and EN (`fr-*-dark.png` and `en-*-dark.png`).
