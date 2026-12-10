import { fromZonedTime } from "date-fns-tz"

import type {
  CalendarEvent,
  CalendarEventSource,
  CalendarWindowReader,
  DateOnlyCalendarEventV1,
  TimedCalendarEventV1,
} from "@/features/calendar/data"

export const ACCESSIBILITY_PROBE_ANCHOR = new Date("2026-06-15T12:00:00")
export const ACCESSIBILITY_PROBE_INITIAL_VERTICAL_OFFSET = 9 * 60

export type AccessibilityProbeDiagnostic =
  | {
      kind: "target-frame"
      identity: string
      order: number
      frame: Readonly<{ x: number; y: number; width: number; height: number }>
    }
  | { kind: "route"; uid: string }

export function recordAccessibilityProbeDiagnostic(
  diagnostic: AccessibilityProbeDiagnostic,
): void {
  console.log(`[calendar-accessibility-probe] ${JSON.stringify(diagnostic)}`)
}

function event(
  zone: string,
  uid: string,
  startsAt: string,
  endsAt: string,
  source: CalendarEventSource = "synced",
  overrides?: {
    title?: string
    color?: string
    location?: string
  },
): TimedCalendarEventV1 {
  return {
    version: 1,
    kind: "timed",
    allDay: false,
    identity: { source, uid },
    id: uid,
    title: overrides?.title ?? `Fixture ${uid}`,
    color: overrides?.color ?? "#1E88E5",
    startsAt: fromZonedTime(startsAt, zone),
    endsAt: fromZonedTime(endsAt, zone),
    location: overrides?.location ?? "Room 1",
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: source === "synced" ? "fixture-calendar" : undefined,
  }
}

function allDayEvent(
  uid: string,
  title: string,
  startDay: string,
  endDay: string,
  color: string,
): DateOnlyCalendarEventV1 {
  return {
    version: 1,
    kind: "date-only",
    allDay: true,
    identity: { source: "synced", uid },
    id: uid,
    title,
    color,
    startDay,
    endDay,
    startsAt: new Date(`${startDay}T00:00:00.000Z`),
    endsAt: new Date(`${endDay}T00:00:00.000Z`),
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "fixture-calendar",
  }
}

export function accessibilityProbeFixture(
  zone: string,
): readonly TimedCalendarEventV1[] {
  return [
    event(zone, "probe-early", "2026-06-15T01:00:00", "2026-06-15T02:00:00"),
    event(zone, "probe-tied-b", "2026-06-15T10:00:00", "2026-06-15T11:00:00"),
    event(zone, "probe-tied-a", "2026-06-15T10:00:00", "2026-06-15T11:00:00"),
    event(
      zone,
      "probe-tied-personal",
      "2026-06-15T10:00:00",
      "2026-06-15T11:00:00",
      "personal",
    ),
    event(
      zone,
      "probe-tied-short",
      "2026-06-15T10:00:00",
      "2026-06-15T10:30:00",
    ),
    event(
      zone,
      "probe-overlap-a",
      "2026-06-15T11:00:00",
      "2026-06-15T12:00:00",
    ),
    event(
      zone,
      "probe-overlap-b",
      "2026-06-15T11:15:00",
      "2026-06-15T12:15:00",
    ),
    event(zone, "probe-tiny-a", "2026-06-15T12:00:00", "2026-06-15T12:02:00"),
    event(zone, "probe-tiny-b", "2026-06-15T12:03:00", "2026-06-15T12:05:00"),
    event(zone, "probe-late", "2026-06-15T23:00:00", "2026-06-15T23:45:00"),
    event(
      zone,
      "probe-next-date",
      "2026-06-16T01:00:00",
      "2026-06-16T02:00:00",
    ),
  ]
}

/** A window reader that serves the fixture in every chunk, for the probe route. */
export const accessibilityProbeReader: CalendarWindowReader = async ({
  chunks,
  displayZone,
}) => ({
  chunks: new Map(
    chunks.map((chunk) => [
      chunk.start,
      { events: accessibilityProbeFixture(displayZone), checklist: new Map() },
    ]),
  ),
  visibleCalendarIds: new Set(["fixture-calendar"]),
  rejectedCounts: {
    "invalid-identity": 0,
    "invalid-start": 0,
    "invalid-end": 0,
    "reversed-range": 0,
    "invalid-date-range": 0,
  },
})

/**
 * Dense university-timetable fixture for live dev-build visual/gesture QA on
 * the week of 2026-06-15 (leaving 2026-06-22 empty to verify all-day collapse):
 * 4-way overlap + dark-mode color extremes, 4 stacked all-day events (+N
 * chooser) with a 3-day span, >=24h timed all-day, <24h overnight split, and
 * late-evening 22:00-23:30 FAB clearance.
 */
export function denseTimetableFixture(zone: string): readonly CalendarEvent[] {
  return [
    // 4 stacked all-day events on Monday 2026-06-15 (triggers +N pill & EventChooser),
    // including a 3-day span (Mon–Wed) for squared multi-day edges.
    allDayEvent(
      "dense-allday-span",
      "Finals Week",
      "2026-06-15",
      "2026-06-18",
      "#7C3AED",
    ),
    allDayEvent(
      "dense-allday-mon-2",
      "Library Closed",
      "2026-06-15",
      "2026-06-16",
      "#64748B",
    ),
    allDayEvent(
      "dense-allday-mon-3",
      "Campus Career Fair",
      "2026-06-15",
      "2026-06-16",
      "#0D9488",
    ),
    allDayEvent(
      "dense-allday-mon-4",
      "Lab Safety Form",
      "2026-06-15",
      "2026-06-16",
      "#DC2626",
    ),
    // >=24h cross-midnight timed event projects into the all-day lane (Thu–Fri).
    event(
      zone,
      "dense-hackathon-33h",
      "2026-06-18T09:00:00",
      "2026-06-19T18:00:00",
      "synced",
      { title: "Hackathon 33h", color: "#EA580C", location: "Hall A" },
    ),
    // 4 simultaneous overlapping timed classes (dark-mode color extremes).
    event(
      zone,
      "dense-quad-slate",
      "2026-06-15T09:00:00",
      "2026-06-15T10:30:00",
      "synced",
      { title: "Linear Algebra", color: "#64748B", location: "B101" },
    ),
    event(
      zone,
      "dense-quad-navy",
      "2026-06-15T09:00:00",
      "2026-06-15T10:30:00",
      "synced",
      { title: "Compilers", color: "#1E3A8A", location: "C204" },
    ),
    event(
      zone,
      "dense-quad-yellow",
      "2026-06-15T09:00:00",
      "2026-06-15T10:30:00",
      "synced",
      { title: "Design Studio", color: "#FACC15", location: "A02" },
    ),
    event(
      zone,
      "dense-quad-crimson",
      "2026-06-15T09:00:00",
      "2026-06-15T10:30:00",
      "personal",
      { title: "Advisor Sync", color: "#DC2626", location: "Lab 3" },
    ),
    // Staggered 2-way overlap + normal blocks across Tue/Wed/Thu/Fri.
    event(
      zone,
      "dense-tue-a",
      "2026-06-16T10:00:00",
      "2026-06-16T12:00:00",
      "synced",
      { title: "Algorithms", color: "#10B981", location: "Amphi 2" },
    ),
    event(
      zone,
      "dense-tue-b",
      "2026-06-16T11:00:00",
      "2026-06-16T12:30:00",
      "synced",
      { title: "Databases Lab", color: "#7C3AED", location: "Info 4" },
    ),
    event(
      zone,
      "dense-wed-mid",
      "2026-06-17T14:00:00",
      "2026-06-17T16:00:00",
      "synced",
      { title: "Operating Systems", color: "#0D9488", location: "B203" },
    ),
    event(
      zone,
      "dense-thu-mid",
      "2026-06-18T13:30:00",
      "2026-06-18T15:30:00",
      "synced",
      { title: "Networks", color: "#1E88E5", location: "D12" },
    ),
    // <24h overnight timed event split across Tue 22:30 -> Wed 01:30.
    event(
      zone,
      "dense-overnight",
      "2026-06-16T22:30:00",
      "2026-06-17T01:30:00",
      "synced",
      { title: "Night Observatory", color: "#1E3A8A", location: "Dome" },
    ),
    // Late-evening event near 11 PM for Android FAB clearance & pinch checks.
    event(
      zone,
      "dense-late-fri",
      "2026-06-19T22:00:00",
      "2026-06-19T23:30:00",
      "synced",
      { title: "Late Seminar", color: "#EA580C", location: "E105" },
    ),
  ]
}

export const denseTimetableProbeReader: CalendarWindowReader = async ({
  chunks,
  displayZone,
}) => ({
  chunks: new Map(
    chunks.map((chunk) => [
      chunk.start,
      { events: denseTimetableFixture(displayZone), checklist: new Map() },
    ]),
  ),
  visibleCalendarIds: new Set(["fixture-calendar"]),
  rejectedCounts: {
    "invalid-identity": 0,
    "invalid-start": 0,
    "invalid-end": 0,
    "reversed-range": 0,
    "invalid-date-range": 0,
  },
})
