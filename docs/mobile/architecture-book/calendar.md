# Calendar

## Rendering

The Day/Week surface is a feature-owned React Native shell under
`features/calendar/renderer`. It fills the Calendar content owner and presents the
native month/year title above a stable themed canvas, with no secondary date toolbar or arrow
buttons. One windowed native horizontal `ScrollView` owns paging
([ADR 062](./decisions/062-calendar-windowed-native-scrollview-paging.md)). Day pages draw one
dated column and advance by one display-zone civil date, including Saturday and Sunday when Show
weekends is off. Week pages draw five or seven equal-width dated columns and advance by one
complete Monday-first civil week over the complete 00:00–24:00 major-hour and half-hour grid
beside one horizontally pinned hour gutter. The gutter labels, one shared hour-line layer behind
the transparent pages, and the horizontal pager share one full-day row inside a native vertical
`ScrollView`, so UIKit and Android provide drag recognition, deceleration, bounce, and settlement
on both axes while the screen-owned native heading stays outside the scroll content. A horizontal
fling or a labelled screen-reader increment/decrement action moves one day or week according to
the committed mode; one settle commits the date, native title, accessibility context, and
announcement together.

The vertical ScrollView remains on the first native descendant chain and uses automatic
content-inset adjustment, allowing iOS NativeTabs to account for the Liquid Glass tab bar.
One complete timed-viewport width/height/inset measurement feeds a feature-private pure resize
snapshot and monotonic geometry revision. Measurements within 0.5pt of the current geometry are
the same geometry (Android layout rounding is not a resize). Automatic insets that first arrive
with a student's drag, with the frame unchanged, update the snapshot without re-anchoring: no
`scrollTo` lands mid-drag. Header lane, pager, canvas, and vertical bounds replace
atomically. Replacement preserves selected date, explicit mode, scale, and the inset-aware clock
coordinate at the usable center, clamping only at 00:00/24:00. It cancels queued vertical scroll
and pinch work before restoring without animation; the pager re-places the committed page at
`index × newPageWidth` without animation once its new content width has laid out. Live raw offset
and automatic top/bottom insets also feed the Reanimated zoom coordinator. A two-finger pinch
updates one bounded 40–120 pixels-per-hour scale and a focal-preserving raw offset on the UI
thread; React receives only the settled scale/offset. A second finger locks both scroll views
on the UI thread. Vertical callbacks stay gated while the pinch runs, so queued offset events
cannot replace the focal result; the pinch's `onFinalize`, and a committed resize revision,
always ungate them, so a VoiceOver scroll or late momentum end needs no new touch to settle. When
the lock lifts, the pager snaps to the nearest page or settles where it rests. A settled-scale
acknowledgement that reaches React while a second pinch is held never resets that pinch: it
finishes and settles itself, so press ownership is always released.
Settled offset and zoom props acknowledge the live renderer state without issuing another
scroll command. Programmatic scrolling clamps against the live day height, viewport and automatic
insets. iOS enables `scrollToOverflowEnabled` so a focal scroll can arrive before Fabric commits
the new day height; React Native's older native content extent cannot clamp that valid live offset.
Focus reveal, initial/external positioning, background restoration and cancellation share these
bounds. Initial positioning preserves its supplied offset until viewport measurement is available.
Pinch ownership starts on activation. A touch pinch keeps its last two-finger anchor when
release updates report fewer than two fingers; an unactivated gesture cannot restore a
pinch baseline.
Visible grid lines, hour labels and the current-time cue use fixed layout baselines. Their
UI-thread transforms depend directly on the live shared scale and do not rebase when React
acknowledges settlement. An event surface is one rounded view whose `top`/`height` come only from
its UI-thread style: the live shared scale on the committed page, the settled scale elsewhere. It
is laid out at its true height and is never a scaled layer, so at rest its text sits on the pixel
grid while the canvas scrolls (a permanent `scaleY(S) × scaleY(1/S)` pair pushed glyphs off the
pixel-snapped path and made text shift on iOS and Android). One tile component renders on every
page, so the text inset is identical on all of them; settling on a page only adds its invisible
target, and never remounts the painted tile or its text. Each animated style captures the shared
scale directly so Reanimated subscribes to changes. Plain native-layout siblings own event
press/focus targets and the current-time accessibility bounds; they receive settled geometry and
never carry the visual transforms. This keeps independent React layout and Reanimated updates
from combining a new baseline with an old transform. Targets remain activation-gated during
owned movement, and the zoom-dependent conflict overlays use settled target geometry.
Calendar tab reselect-to-top is disabled. A plain adjustable View in the date header's
52-point gutter corner exposes the committed localized day or week context and translated
previous/next actions. It is at least 56 points tall. Neither ScrollView is an accessible
leaf; Android omits the horizontal scroll node while retaining the committed page's event
descendants. One action pages from the committed index, and another action waits for its settle.
One clipped weekday/date strip remains pinned above vertical motion beneath the native month
title. Its fixed spacer matches the hour gutter, and it holds one header slot per mounted page,
keyed and positioned like that page and built from the same frozen page presentation. Each visual
cell uses the locale's narrow one-letter weekday glyph above a larger date number; its accessible
label retains the localized short weekday and date so repeated letters remain unambiguous.
Ordinary dates use secondary gray text in dark appearance. The pager's scroll handler writes the
native horizontal offset to a shared value whose `useAnimatedStyle` projection
(`translateX = −scrollX`) moves the strip with the pages on the UI thread, so there is no React
Native `Animated`, per-frame React state, second pager, responder, timer, or animation owner.
Only the committed slot is accessible; neighbour slots stay hidden until their page settles.
The header grows with the system text scale. Its narrow weekday font size follows measured
cell width, and the date badge bounds its scaled number to the available cell width.
Snap-back, a weekend-preference change, and a geometry change leave the committed date in place
and commit nothing. Monday is an explicit launch input; the pure
display-zone transition model advances Day by one civil date and Week by one Monday-first civil
week. Week presentation removes Saturday/Sunday by weekday identity when the persisted Show
weekends preference is off, while Day still advances through them. Agenda reads its own wider window
(see below). Today is identified in the effective display zone and uses a primary weekday glyph plus a
fixed, fully circular primary-filled date badge whose number uses the screen background color. This
shape and typography distinction accompanies localized semantics. One controller-owned clock in
`features/calendar/data/clock.ts` drives that cue, the Today action, and the timeline's current-time
presentation. It refreshes at the next displayed minute only while the route is focused and the app
is active, recomputes immediately on focus or foreground return, and clears its pending timeout on
blur, background, and unmount. The renderer receives the resulting `Date` value and remains
timer-free. There is no additional single-date header or permanent paging toolbar.

On the first complete timed-viewport measurement of a mount, `NOW_VIEWPORT_FRACTION` places the
effective-zone current minute 30% down the usable automatic-inset viewport. The raw offset clamps
against explicit 00:00–24:00 bounds at the settled scale. Later clock ticks, foreground returns,
geometry revisions, zoom settlements, and accepted date or mode transitions preserve the mounted
viewport instead of seeking again. Each page containing today's column draws a rule with a filled
leading cap. The committed centre-page rule carries the single localized current-time accessibility
label; the gutter has no duplicate visible time chip. Pages without today, including a hidden
weekend, show neither the indicator nor its semantics. The live indicator coordinate follows
the UI-thread scale while its minute changes only at displayed precision. The renderer passes explicit
full-day bounds to `nowIndicatorPosition`; the shared helper's 07:00–21:00 defaults remain unchanged
for Home and other consumers. Neither clock ticks nor midnight rollover announce or start continuous
idle animation.

The renderer keeps a bounded composition boundary in `owned-calendar-shell`, one
`owned-calendar-coordinator` hook for the vertical owner, pinch and their settlement lifecycle,
one `owned-calendar-pager` hook for the horizontal owner, one `owned-calendar-zoom` hook for live
scale/offset/inset geometry, `owned-calendar-focus` for accessibility focus memory, and passive
`owned-calendar-header`, `owned-calendar-canvas`, `owned-calendar-page` and
`owned-calendar-chooser` presentation units. The clock grid remains inside the canvas unit. These
feature-private views receive frozen page presentations and handlers; they do not import screen
orchestration, storage, navigation, or event data. Ordinary models and closures rely on the
enabled React Compiler rather than manual memoization.

A page is an absolute index: the civil `EpochDay` in Day mode and the week ordinal aligned to the
first weekday in Week mode (`data/page-index.ts`). Pages are keyed by their content address
`mode:epochDay`. The horizontal pager is a UI-thread `Gesture.Pan` (`owned-calendar-pager-gesture.ts`)
over five recycled slots, the centre page ± 2 (`MOUNTED_PAGE_RADIUS`, `data/page-window.ts`). One
shared value, `livePage`, is the continuous position in page units; every page slot and its header
slot sit at `(index − livePage) × pageWidth` (`owned-calendar-pager-slot.tsx`), with a
pixel-aligned `pageWidth`, so pages and header move in lockstep and nothing is ever re-based.
The pan activates after 10 px of horizontal travel and fails to the native vertical scroll after
18 px of vertical travel (about 1.8 : 1, so a 30° diagonal still pages), and a second finger fails
it so the pinch takes over. It follows the finger, clamped to one page either side of the target in
flight. A release faster than 350 px/s pages in its direction; a slower one pages once the drag
passed a third of a page. A critically damped spring lands the page. Each swipe moves the target
at most one page from the one in flight, so rapid swipes chain and a reversal returns exactly one
page; a finger on a moving pager holds it, and a tap releases it to its target. React hears only of
a new target (the slot window slides ahead) and of a settle. The shell presents the next pages to
enter one frame after each target change. A page-space change opens a new generation that rests on
its origin until the UI thread adopts it; settles from an older generation are dropped. The controller
stores only the committed date: the shell reports
`onDateCommitted` once per settle. Today and `focusDate` animate one page when motion is
allowed; a distant target first jumps beside that page, then animates the final page. Accessibility
steps stack into one jump. Live reduced motion uses one direct jump. Mode switches replace geometry
without animation. Going to the background keeps the committed date and the horizontal position. The grid uses filled physical-hairline views in static scroll content, with one
extra hairline of render height so the exact 24:00 closing boundary is not clipped.

`CalendarScreen` passes `useUses24HourClock()` (the device `uses24hourClock`) into pure gutter formatting.
`true` produces 24-hour labels, `false` produces 12-hour day periods, and `null` retains
the deterministic 24-hour convention. Full-day geometry still begins at midnight, but the clipped
00:00 text is omitted; compact secondary labels run from 01:00 through 23:00. The controller retains only settled, clamped clock
offsets, so settled day/week pages and Day/Week/Agenda switches preserve the visible time
without reporting frame-frequency values to React. Gutter labels, minor and major lines, the
24:00 closing boundary, columns, every mounted page and scroll extent derive from the same scale.
Vertical column separators and major horizontal hour lines share the `calendarGridLine` token; half-hour
lines use the same token at reduced opacity. Today's column receives a subtle `calendarTodayColumn` wash.
Day and Week share the validated environment-independent zoom preference; Agenda neither changes
nor resets it. Their native platform menu offers 10-pixel Zoom in/out and Reset commands, anchors
them at the live usable viewport center, disables them at 40/120/60, and announces one settled
percentage.

This remains an intentionally incomplete pre-launch timeline. Positive-duration and point events are
supported on every display-zone day they touch (`classifyTimedEventSupport` → `placement`): an
interval within one day is one tile keyed `source:uid`; an interval shorter than 24 hours that crosses
midnight (23:00–01:00, a Paris class seen from Tokyo) is split into one tile per day, keyed
`source:uid:YYYY-MM-DD`, `[start, 24:00)` then `[00:00, end)`, flagged `continuesBefore`/`continuesAfter`;
a timed interval of 24 hours or more crossing midnight goes to the all-day lane instead of filling whole
columns. A segment spanning an offset transition is drawn on its wall clock (01:30 CET → 04:30 CEST is
01:30–04:30) unless the autumn fold puts the wall end before the start, where the real duration is
drawn; every interval tile has `endMinute > startMinute`. The window reader also reads date-only rows by
floating civil day (`[startDay, endDay)`, never shifted by the display zone) and each `PageColumnV1`
carries a sorted, frozen `allDayTiles` lane (date-only and ≥ 24 h timed events, with span metadata and
per-day keys for multi-day spans). Drawing that lane and final populated-event density tuning remain
pending until their numbered owned-renderer slices land. Positive intervals are
packed before viewport clipping from each complete retained civil day, ordered by start, end, and ordinal
source/UID identity. Half-open adjacency frees a column, while each maximal transitive cluster keeps the
minimum equal-width, non-covering column count. Prepared fractional columns do not change through scroll,
page-away/back, or live and settled zoom projection.
Packing runs on the column's WALL CLOCK, not on instants: a tile's end is its wall-clock start
plus its real duration (clamped to the day end), and overlaps are detected on those projected
intervals. On a fall-back day (Paris, 25 Oct) an event ending exactly on the transition is never
negative or empty, and 02:15 CEST and 02:15 CET share their row in two columns. Wall-clock
minutes come from a cached `Intl.DateTimeFormat` (`hourCycle: "h23"`) in the display zone, never
from a device-local proxy `Date`, whose fields follow the device's DST rules. Day and week
starts are computed on civil day keys and mapped with `dayKeyToDate`, which starts a
midnight-DST-gap day (America/Santiago, Africa/Cairo, America/Havana) at its 01:00.
Timed equality is a point fact: bounded reads include its instant at the inclusive lower range edge
and exclude it at the upper edge. A point draws a centered 4dp marker; a positive interval keeps its
exact minute-derived height. The one event button uses separate geometry clamped to the full-day plane
and reaches 44pt on iOS or 48dp on Android without stretching either visual. Constrained tiles keep the
title first and omit lower-priority location/checklist lines unless their complete line fits. The single
committed-page button still announces the full localized title, time, optional location and checklist
meaning and routes by original UID; neighbour visuals and child text add no semantic nodes. The
native vertical and horizontal ScrollViews and the pinch cancel a pending press when movement takes
ownership.
If actual platform-minimum target rectangles intersect with positive area, every tile remains visible.
One localized, non-semantic chooser overlay covers the union for pointer taps; its accessible modal
— a bottom sheet titled "Overlapping events" with a grabber, a Close button and inset-grouped rows
(accent bar, title, time · location, iOS chevron; a selection haptic on pick) — lists each complete
event label exactly once in stable start/end/identity order and routes only the chosen original UID. Each visible tile remains the sole semantic button for its own identity, ordered
with the committed page and activated directly by assistive tools. Its semantic target stays tied to
meaningful visible geometry ([ADR 061](./decisions/061-calendar-conflict-pointer-and-assistive-targets.md)).
Boundary-touching targets stay direct; no z-order guess, hidden event, duplicate semantic target, or
event-count threshold determines this behavior. Native assistive operation remains final QA evidence.

Imported event colors pass through the theme layer's deterministic OKLCH appearance resolver
(`resolveEventAppearance` from `@/theme`, `src/theme/event-appearance.ts`), shared with `EventSurface`
so the grid, Home and the agenda draw the same colors for one event (ADR
[076](./decisions/076-event-surface.md)). It validates six-digit sRGB input, derives a chroma-preserving
scheme-aware opaque surface (separated from `calendarCanvas` in dark mode and `backgroundGrouped` in light
mode), selects hue-tinted `foreground` and `secondaryForeground` inks that both meet at least 4.5:1
contrast (7:1 under increased contrast), derives a 1px hue-tinted `border` overlay (painted independently
of Yoga layout so point markers and line budgets are unaffected, with continuation edges left open), and
adjusts a source-derived `accent` stripe to at least 3:1 against the canvas (4.5:1 under increased
contrast). The high-text-contrast signal is `useIncreasedContrast`
(`src/hooks/use-increased-contrast.ts`): Android's supported setting raises the text/accent floors and
replaces the 1px inner border with a foreground `outline` (2px on timed tiles and `EventSurface`, 1px on
all-day bars);
unsupported platforms deterministically use the normal policy. Host tests prove values, geometry, semantics and routing. Physical target feel,
increased-contrast rendering, VoiceOver and TalkBack remain T28 device evidence.
Shared time-grid helpers still default to 07:00–21:00; only the owned shell opts into
explicit full-day bounds. One fling or accessibility action moves one adjacent day or week
according to the committed mode; there is no multi-page fling or date-picker pager.

The app owns pure calendar primitives for grouping, time-grid math, overlap layout,
day keys, and formatting. Home and Agenda use the applicable primitives without
depending on the timeline renderer. The shell consumes a committed timeline mode, civil anchor,
display zone, and a page presenter, and derives every page identity from them.

Every displayed timed-event value and day boundary is computed in the effective display
zone ([ADR 035](./decisions/035-display-timezone-preference.md)). Consumers obtain the
zone from `useDisplayZone()` and pass it explicitly to formatters, day-key and bucketing
helpers, and time-grid math; helpers never read the zone implicitly. `CalendarScreen`
uses the same explicit zone for its selected-date heading and Agenda range. Launch weeks
start on Monday through an explicit first-weekday input, and whole-week shifts compose
civil day-key helpers rather than fixed-duration milliseconds. Page indexes are pure integer
`EpochDay` arithmetic with no timezone formatting; a page's dates become instants only through
the display zone. A zone's UTC offset comes from `zoneOffsetMinutes` at the instant (lint L11);
the timed-event classifier uses it to defer an event that crosses an offset transition. The
development accessibility probe (`src/test-support/owned-calendar/accessibility-probe.ts`) places
its fixtures on display-zone wall-clock hours of 15 June 2026, so it reads the same in any zone.
Deriving a displayed time or day from device-local `Date` fields
or `toLocaleString` is a defect. All-day events are
the exception: they stay on the floating UTC-day-key path and never shift with the
preference.

`CalendarScreen` owns one committed timeline mode and civil anchor and resolves its localized
heading in the effective display zone. Day→Week selects the containing Monday-first week;
Week→Day selects its first date. The validated Day/Week/Agenda choice persists per installation,
survives backend reset, and defaults to Week when missing or corrupt; selected date and clock
offset remain fresh-process state. A valid one-shot `focusDate` and the retained Today action
normalize to the target day or containing launch week and move the pager to that page. A
settle reports a page only once, and a stale or replaced scroll event cannot relabel the
settled screen. Agenda reads its own bounded window, `[focus − 7 days, focus + 45 days)`,
mounted only while Agenda is shown, where the focus day is today when the selected period
holds it and the selected period's start otherwise. "Show earlier days" adds 14 days and
"Show more days" adds 30 — scrolling near the end triggers it once per window end
(`onEndReached`), the footer stays as the explicit accessible trigger; the pane is keyed by its focus day, so Today or a deep link starts
from the default window again. The list opens scrolled to the focus day, marks today in its
day header, prints the month above the first day of each month, and keys rows by
`source:uid`. `groupEventsByDay` buckets date-only events by their floating civil
`[startDay, endDay)` (never the UTC-midnight `startsAt`, which a negative-offset zone reads as
the day before) and projects every multi-day event onto each day it covers, clipped to the
window, all-day rows first. Agenda keeps checklist progress, refresh/retry, synced and
personal event activation, and unified event-details navigation. Each row carries a native
long-press menu (iOS SwiftUI context menu, Android anchored M3 menu from the surface's long press):
Open details, then Edit and a confirmed Delete for a personal event or Hide this occurrence for a
synced one; the same commands are accessibility actions on the row.

The screen mounts one compact status banner above every view (`calendar-screen-status.tsx`):
offline (TanStack `onlineManager`, bound to `expo-network`; `useIsOnline` in
`src/api/query-managers.ts`) or a sync error, both with Retry and the last good rows still
shown, then no calendar, or
every calendar hidden, the last two linking to `/user-calendars` — those and Agenda's empty period
are inline `StatusView`s. Agenda adds the
empty-period notice only when no screen status shows. The view menu (a native `MenuView` behind a
label + native chevron glyph; inline sections View / Zoom / Refresh with SF Symbols; a selection
haptic on a view switch) carries a Refresh command, the sync entry point in Day and Week, which have no pull-to-refresh. Agenda retains the settled timeline anchor without claiming active-section
transfer before T18. Complete Today/direct-date intent remains T17.

Every geometry helper the renderer reaches for on the UI thread lives in
`features/calendar/data/time-grid.ts` and carries the `"worklet"` directive, transitively:
a worklet that calls a plain JS function throws at runtime, and a `useAnimatedStyle`
computing a top offset from `minuteToPixel` is exactly that shape. Neither `tsc` (the
directive is a string) nor Jest (the Reanimated mocks evaluate on the JS thread) can see
the fault, so a device is the only place it surfaces. Two gates stand in for the device:
`local/no-js-call-in-worklet` rejects a UI-thread call to a helper that is not blessed
worklet-safe, and time-grid's "UI-thread (worklet) contract" suite asserts Babel stamped
`__workletHash` on every export but `nowIndicatorPosition`, which is Intl-bound and pinned
JS-thread-only. New UI-thread math belongs in that module with the directive; anything a
worklet calls must itself be a worklet.

## Event source

`CalendarEvent` is a schema-versioned tagged UI domain: `TimedCalendarEventV1` carries validated
instant bounds, while `DateOnlyCalendarEventV1` carries exclusive floating civil-day bounds without
rewriting stored or wire facts. The Calendar timeline reads through one screen-level
`CalendarWindowStore` (`data/calendar-window-store.ts`, bound by `useCalendarWindow`):

1. it keeps the 28-day chunks, aligned to the first weekday, that hold the mounted pages plus one
   chunk either side, and reads missing chunks in one batched, half-open, range-scoped read of
   synced and personal timed rows ([storage.md](./storage.md));
2. it totally validates rows, isolates malformed siblings, and reports only static rejection
   reasons plus aggregate counts once per read revision;
3. each page selects its rows from its chunk and removes cancelled events, invisible/deleted
   sources, and hidden UID/name matches before any visual, semantic, or checklist projection;
4. `presentPage` (`data/page-presenter.ts`) returns one recursively immutable `PagePresentationV1`
   per page: sorted, placed timed tiles that retain original synced or personal UID, minute
   geometry, safe color, title/location, checklist summary, time and accessibility labels, the
   chronological accessibility order, and the date-header label parts.

Do not duplicate these filters in screens. Synced rows remain verbatim cache data;
formatting and all-day conversion are rendering projections. Agenda and Home keep their own
range live queries through `useCalendarEvents`, which applies the same filters.

Every page has an explicit status: a chunk never read is `loading`, a failed read is `error`,
and only a completed read is `ready`. A `loading` or `error` page draws its date headers and the
shared grid with no tiles; a loading page is marked busy and never presented or announced as an
empty day. A re-read keeps the previous rows until it lands, and pages are content-addressed, so
a late result can fill only its own page. Presentations live in a 16-page LRU keyed by
`pagePresentationCacheKey` (page key, status, row, filter and visible-calendar revisions, every
label input including the device 12/24-hour preference), so a
page that re-enters the window is not rebuilt; formatter results are memoized per locale and
zone. The zoom-dependent conflict plan stays in the page component.

## Sync and offline behavior

Sync sends durable user-calendar tokens to the generated batch endpoint and replaces
`calendar_events` in one synchronous SQLite transaction (`commitSync`). That transaction re-reads
`user_calendars` first and writes only rows of calendars that still exist, so a calendar removed
while the request was in flight never has its events written back (no calendar left → the table
is emptied). Rows are deduplicated by `uid`, first occurrence in server calendar order: two
calendars commonly share an iCal UID (a shared lecture, a public holiday), and `uid` is the
primary key and the key of event details, hidden events and checklists. Each DTO is mapped with
`tryDtoToRow`: a row whose dates do not parse is skipped and the skip count is recorded once
(`calendar/sync-rows`) instead of failing the whole sync. Remote calendar renames are written
afterwards in one batched transaction (`updateNames`), a separate failure domain. One
module-level coordinator serializes all hook instances: ordinary triggers join the active pass,
while import requests one coalesced `freshAfterCurrent` pass that rereads durable tokens after
the active pass settles, even after failure. The queued slot is released when that pass starts,
so a fresh request arriving during it queues another pass instead of joining one that already
read its tokens. No older response can therefore replace the imported calendar's later snapshot. The
operation distinguishes events-ready (including valid empty content and stale-name metadata), no
held calendars, and pre-commit remote/read or event-write failures. Import success is gated by the
transactional event commit; later name convergence and fire-and-forget Activity refresh cannot
revoke readiness. A fetch failure keeps the last good local rows and produces a recoverable UI
state. A local transaction failure is unexpected and is recorded through `@/firebase` (ADR
[059](./decisions/059-calendar-import-finalization.md)).

SQLite live reads are coalesced per macrotask. Calendar timeline chunk reads use SQL half-open
intersection predicates with no row limit; page navigation reads only local chunks and never
starts sync or network work. Repositories must
use synchronous Drizzle transaction callbacks with `.run()` executors because the Expo
SQLite synchronous driver does not await async callbacks.

Sync runs at startup, manual refresh, source changes, and notification receipt.
`calendar_events` is disposable cache and is rebuilt from durable source tokens; it is not a
migration/import target.

A launch whose startup sync failed (offline) or left calendar names stale is retried passively
on a `background → active` return (`useStartupSync`), at most once per five minutes
(`FOREGROUND_RETRY_COOLDOWN_MS`); once a pass succeeds, foreground returns stop syncing. An
`inactive → active` blip (control centre, notification shade) is not a return to the app.

**A successful sync fires a forced Activity refresh (TIM-399, ADR
[049](./decisions/049-activity-trigger-edges-and-failure-isolation.md)).** It is placed
immediately after the event write commits — the spec's trigger is "after event storage
succeeds" — and **before** the name-convergence block, which is a separate failure domain
whose throw must not suppress it. The call is unawaited, so `isSyncing` is not held open on an
unrelated request, and it is neither `catch`-wrapped nor inspected: `refreshNewestPage` never
rejects, so **an Activity failure structurally cannot change the sync's result**. A
`{ status: "failed" }` outcome is not a sync failure and never reaches `isError`. Neither
non-success path reaches the call: the zero-token branch returns before it, and a `commitSync`
throw returns from its own catch.

The server normalizes recognized ADE iCal export URLs immediately before each upstream
fetch. Explicit `firstDate`/`lastDate` pairs and `nbWeeks` links use a rolling UTC window
from 12 calendar months before through 12 calendar months after the fetch date. Because a
successful sync replaces the cached upstream content, events older than that retained year
can disappear. The normalized URL is ephemeral: the original source URL remains stored so
creation and every later eligible sync recompute the window instead of persisting dates that
can expire. The enforcing boundary is
[`AdeExportWindowRenamer`](../../../server/src/modules/fetch/renamers/ade-export-window-renamer.ts),
with recognition and sync-cadence coverage beside the renamer and in the fetch/calendar-sync
service tests.

Before any fetch strategy, renamer, retry, or outbound request, the server validates the
submitted source in [`FetchService`](../../../server/src/modules/fetch/services/fetch.service.ts).
The pure [calendar-source classifier](../../../server/src/modules/fetch/calendar-source-classifier.ts)
accepts absolute HTTP(S) and `webcal` URLs and rejects only malformed or unsupported
sources and exact, evidenced timetable UI host/path pairs. It does not infer feed status
from generic paths. Every rejection returns the stable `Unsupported calendar URL` error;
new-calendar failures still record the full original source, and accepted eventless feeds
still fail with `No events found`. Valid ADE and Celcat exports continue through the
existing renamers and fetchers. The [classifier tests](../../../server/src/modules/fetch/calendar-source-classifier.test.ts),
[fetch-boundary tests](../../../server/src/modules/fetch/services/fetch.service.test.ts), and
[calendar-sync tests](../../../server/src/modules/calendar-sync/services/calendar-sync.service.test.ts)
enforce these behaviors.

Server sync telemetry is owned by the
[server observability runbook](../../server/observability.md), not by the mobile sync
seam. Calendar URLs and tokens must never become telemetry dimensions. The server uses
only its reviewed finite upstream classifier. Stored application metrics are
collector-merged series derived from DELTA measurements, without per-pod labels;
this boundary changes neither the mobile API nor local sync behavior. Unexpected
mobile-local failures continue to use the privacy-safe `@/firebase` seam.

The server gives batch sync a ten-second work budget inside the client's 15-second
request timeout. Disconnect and deadline cancellation propagate to upstream iCalendar
requests; at most three due calendars run concurrently, queued work does not start after
cancellation, and every started operation settles before the batch returns. Retry-enabled
sources make at most two attempts inside a shared nine-second fetch budget (seven seconds
maximum per attempt). Failed, cancelled, or unstarted calendars retain last-known content
in the unchanged response shape.

Due-calendar selection is oldest-first and metadata-only: it loads the school relation
but not stored event JSON. A successful fetch loads previous content exactly once under
the existing persistence lock for atomic diff/log writes; final response hydration remains
separate. The regression scenarios live in the server's `calendar-sync` module tests.

## Surfaces

- Calendar offers the owned Day/Week shell and Agenda, with platform-specific native chrome.
  Day and Week share one full-day native vertical scroll surface, a horizontally pinned gutter, one
  windowed native horizontal pager with about five mounted pages, reduced-motion settlement, hidden
  neighbour/grid semantics, accessible previous/next alternatives, and one pinned localized five/seven-date
  header aligned with every clock page. Day has one column; Week has five or seven, and both use
  bounded shared zoom with accessible native menu commands. A fresh mount opens around the current
  display-zone minute and shows the shaped column rule; the committed rule carries current-time
  semantics without a duplicate visible gutter chip. The visible gutter omits 00:00, uses compact
  secondary labels for 01:00–23:00, and shares one separator family across columns and major hours.
  Header cells use localized narrow weekday glyphs, larger date numbers, and a filled circular Today
  badge. Supported
  ordinary timed tiles use live-scale minute geometry, show title/location/checklist progress, and
  expose one semantic button per committed event; intersecting pointer targets use one explicit
  non-semantic conflict overlay and an accessible chooser modal. Title and location share compact 11/13
  typography capped at 1.25× Dynamic Type, with `numberOfLines` derived from the settled height
  (location takes the last line once two fit) and a tail ellipsis; Android drops font padding.
  Tiles narrower than `MIN_TILE_WIDTH` show colour only. A pressed tile dims to the pressed state
  opacity. Title weight supplies the hierarchy. Rounded two-unit event surfaces begin flush with the left day boundary and
  retain two units before the next separator. Activation passes the original UID to the shared details
  route. Neighbour pages and decorative grid content stay hidden from accessibility.
- The calendar screen owns product orchestration and event loading. Its controller owns
  view/selected-date state and one-shot focus selection; header and the shared status banner
  are separate components.
- The adjustable page control settles on a ready **or** failed page, so a read error never
  traps it, and paging with it forgets the remembered event focus: focus stays on the control
  and the new heading is announced. The date-header strip is `pointerEvents="box-none"` so
  Explore-by-Touch reaches the day headings; a committed heading registers through a ref
  cleanup that removes it from the focus map only while it still holds that node.
- `calendar-focus-observer` on iOS keeps one process-wide hub that listens for
  `elementFocusedNotification` only while VoiceOver runs and an observer view is in a window
  (following `voiceOverStatusDidChangeNotification`). On Android, child insertion never throws
  on Fabric's mounting path and leaves the frame to Yoga. The TS wrapper falls back to a plain
  `View` when the binary has no view config for the module.
- Home shows today only, separating all-day and timed events. When today is empty it may
  summarize the next active day without substituting that day into today's timeline.
- Event details are shared by personal and synced events and include the event checklist.
  The route-facing screen owns only route/read/locale inputs and explicit loading,
  not-found, and resolved outcomes. Feature-internal calendar UI modules own status
  presentation, the resolved-event `HeaderToolbar` boundary, and rich content/checklist
  composition; they do not widen the calendar feature barrel.
- Event details draw on `RootPage surface="grouped"` inside a `KeyboardAwareScrollView`
  (interactive keyboard dismissal on iOS, on-drag on Android): an unboxed hero (accent bar in the
  event color, selectable title, day line, then time range · duration), a details card
  (location, calendar when 2+ calendars, teachers — omitted when empty), a description card with
  links opening the brand-tinted in-app browser, the checklist card, and an "Updated …" footnote
  for synced events only. The header is a `HeaderToolbar`: personal events get Edit plus a `•••`
  menu with Share and a destructive Delete Event (alert-confirmed); synced events get Share plus
  direct Hide this occurrence / Hide all with this title, or Unhide event when hidden. Success,
  failure and warning haptics mark those commands; a failed hide or delete keeps the screen with an
  `ErrorNotice`.
- The event checklist is an inset-grouped card: each item is a `SwipeableRow` (trailing red
  Delete) around a borderless `ListCell` with a circular check, a multi-line note (backspace in an
  empty note deletes it) and a `•••` `MenuView` (Move up / Move down / Delete). Reorder and delete
  are also custom accessibility actions on the note. The card ends with a "+ Add item" row; the
  header shows done/total progress when items exist.
- Home upcoming/all-day/timed summaries and Agenda rows
  hide zero-item progress and share the explicit completed/total indicator. The visual
  primitive is excluded from accessibility; each owning event label announces the
  localized completed-of-total phrase once.
- Personal events expose edit/delete actions; synced events expose hide/unhide behavior.
- A Home action may pass a one-shot `focusDate` to Calendar, which consumes it after use.

## Verification

The compiled pinch contract runs the renderer through the Expo native Babel configuration and
uses the installed Reanimated mapper registry to exercise shared-value subscriptions without React
rerenders. It checks event endpoints, one unscaled surface per tile (no `scaleY` at rest), text scale 1,
settled target bounds, that an unsettled page keeps its painted tile and holds its geometry through a
pinch, and both mixed native layout/transform delivery orders. It models style composition rather
than UIKit/Fabric paint or assistive technology; native verification remains a separate requirement.

Unit/component tests cover display-zone day/week civil arithmetic, mode persistence and corrupt
recovery, page index/window/re-base arithmetic, UI-thread settlement and stale-event filtering,
one/five/seven-column geometry, page identity that survives crossings, several swipes before React
commits, native scroll settlement/restoration, atomic settled screen context,
Calendar remount and selection, Agenda grouping/routing, filtering, sync orchestration, failure
states, bounded query predicates, chunk sequencing and out-of-order completion, page status,
presentation-cache bounds, total row validation, malformed-sibling isolation, immutable page
models, original-UID activation, the lifecycle-scoped minute clock, fresh-open full-day clamps,
indicator visibility, identity-stable overlap permutations, complete transitive clusters, equal fractional
columns, geometry-derived conflict components, chooser cancellation/routing, and the repository cutover contract. `calendar-owned-shell.contract.test.ts` pins the clock as the calendar's
only timer owner, keeps the renderer timer-free, and rejects repeating animation work. Native held-drag mode switching, pinch
arbitration/focal stability, visible-hour continuity, preference restart, weekend traversal,
assistive technology, platform chrome, and physical-device presentation remain recorded owner
checks and are not claimed by host automation. Final supported-density calibration and all-day-lane
behavior remain outside this milestone.
