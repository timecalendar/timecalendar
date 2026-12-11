import type { CalendarEvent } from "@/features/calendar/data"
import type { ChecklistProgressMap } from "@/features/event-checklists"
import {
  buildSubjectOverride,
  toSubjectOverrideMap,
  withSubjectOverrides,
} from "@/features/subject-customization/data"

import {
  buildWidgetSnapshot,
  type BuildWidgetSnapshotInput,
  WIDGET_SNAPSHOT_EVENT_LIMIT,
  widgetSnapshotContentKey,
} from "./snapshot"
import { widgetEventPath } from "./use-widget-snapshot-sync"

const NOW = new Date("2026-12-11T09:30:00.000Z")
const HOUR = 60 * 60 * 1000
const at = (hoursFromNow: number) =>
  new Date(NOW.getTime() + hoursFromNow * HOUR)

function timed(
  id: string,
  startHours: number,
  endHours: number,
  overrides: Partial<CalendarEvent> = {},
): CalendarEvent {
  return {
    version: 1,
    identity: { source: "synced", uid: id },
    id,
    title: id,
    color: "#1E88E5",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "calendar-1",
    kind: "timed",
    allDay: false,
    startsAt: at(startHours),
    endsAt: at(endHours),
    ...overrides,
  } as CalendarEvent
}

function allDay(id: string): CalendarEvent {
  return {
    version: 1,
    identity: { source: "synced", uid: id },
    id,
    title: id,
    color: "#1E88E5",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "calendar-1",
    kind: "date-only",
    allDay: true,
    startDay: "2026-12-11",
    endDay: "2026-12-12",
    startsAt: new Date("2026-12-11T00:00:00.000Z"),
    endsAt: new Date("2026-12-12T00:00:00.000Z"),
  }
}

const build = (
  events: CalendarEvent[],
  overrides: Partial<BuildWidgetSnapshotInput> = {},
) =>
  buildWidgetSnapshot({
    now: NOW,
    events,
    checklistProgress: new Map(),
    examUids: new Set(),
    locale: "fr",
    timeZone: "Europe/Paris",
    eventPath: widgetEventPath,
    ...overrides,
  })

const uids = (events: CalendarEvent[]) => build(events).events.map((e) => e.uid)

describe("buildWidgetSnapshot", () => {
  it("emits the versioned envelope with the display locale and zone", () => {
    expect(build([])).toEqual({
      version: 1,
      generatedAt: NOW.getTime(),
      locale: "fr",
      timeZone: "Europe/Paris",
      events: [],
    })
  })

  it("keeps the ongoing class first and projects it compactly", () => {
    const snapshot = build([
      timed("next", 1, 3),
      timed("ongoing", -1, 0.5, { location: "B204", title: undefined }),
    ])
    expect(snapshot.events[0]).toEqual({
      uid: "ongoing",
      title: null,
      location: "B204",
      startsAt: at(-1).getTime(),
      endsAt: at(0.5).getTime(),
      color: "#1E88E5",
      isExam: false,
      pendingTasksCount: 0,
      kind: "synced",
      path: "event-details/ongoing",
    })
    expect(snapshot.events.map((e) => e.uid)).toEqual(["ongoing", "next"])
  })

  it("drops ended events and orders upcoming ones by start, then uid", () => {
    expect(
      uids([
        timed("later", 5, 6),
        timed("ended", -3, -1),
        timed("b", 2, 3),
        timed("a", 2, 4),
        timed("ends-now", -2, 0),
      ]),
    ).toEqual(["a", "b", "later"])
  })

  it("carries tomorrow's classes so the widget rolls over offline", () => {
    expect(
      uids([timed("tomorrow-morning", 23, 25), timed("today", 1, 2)]),
    ).toEqual(["today", "tomorrow-morning"])
  })

  it("stays within the seven-day horizon and skips all-day events", () => {
    expect(
      uids([
        timed("in-6-days", 6 * 24, 6 * 24 + 1),
        timed("in-8-days", 8 * 24, 8 * 24 + 1),
        allDay("holiday"),
      ]),
    ).toEqual(["in-6-days"])
  })

  it("never shows cancelled events, even if the seam let one through", () => {
    expect(uids([timed("cancelled", 1, 2, { canceled: true })])).toEqual([])
  })

  it("flags exams from the synced type and never a personal event", () => {
    const personal = timed("mine", 2, 3, {
      identity: { source: "personal", uid: "mine" },
    })
    const snapshot = build(
      [timed("exam", 1, 2), personal, timed("lecture", 3, 4)],
      {
        examUids: new Set(["exam", "mine"]),
      },
    )
    expect(snapshot.events.map((e) => [e.uid, e.isExam, e.kind])).toEqual([
      ["exam", true, "synced"],
      ["mine", false, "personal"],
      ["lecture", false, "synced"],
    ])
  })

  it("flags a non-exam course renamed to an exam title, like every other surface", () => {
    const override = buildSubjectOverride(
      {
        rawTitle: "ALGO201 - Algorithmique",
        customTitle: "Partiel Algo",
        customColor: undefined,
        emoji: undefined,
        note: undefined,
      },
      NOW,
    )
    if (override === null) throw new Error("override expected")
    const feed = [
      timed("algo", 1, 2, { title: "ALGO201 - Algorithmique" }),
      timed("lecture", 2, 3, { title: "Analyse" }),
    ]
    // The exam uids come from the raw feed rows, which carry no exam signal.
    const seen = withSubjectOverrides(feed, toSubjectOverrideMap([override]))
    const snapshot = build([...seen], { examUids: new Set() })
    expect(snapshot.events.map((e) => [e.uid, e.title, e.isExam])).toEqual([
      ["algo", "Partiel Algo", true],
      ["lecture", "Analyse", false],
    ])
  })

  it("counts unchecked checklist items as pending tasks", () => {
    const checklistProgress: ChecklistProgressMap = new Map([
      ["lab", { completed: 1, total: 3, isComplete: false }],
      ["done", { completed: 2, total: 2, isComplete: true }],
    ])
    const snapshot = build(
      [timed("lab", 1, 2), timed("done", 2, 3), timed("none", 3, 4)],
      {
        checklistProgress,
      },
    )
    expect(snapshot.events.map((e) => e.pendingTasksCount)).toEqual([2, 0, 0])
  })

  it("caps the payload at the event limit", () => {
    const many = Array.from({ length: 40 }, (_, index) =>
      timed(`e${String(index).padStart(2, "0")}`, index + 1, index + 1.5),
    )
    const snapshot = build(many)
    expect(snapshot.events).toHaveLength(WIDGET_SNAPSHOT_EVENT_LIMIT)
    expect(snapshot.events.at(-1)?.uid).toBe("e15")
  })

  it("encodes route-unsafe uids into the deep-link path", () => {
    const snapshot = build([timed("event/12345@example.fr", 1, 2)])
    expect(snapshot.events[0]?.path).toBe(
      "event-details/event~2F12345@example.fr",
    )
  })
})

describe("buildWidgetSnapshot edge cases", () => {
  const instant = (iso: string) => new Date(iso)

  it("keeps a class that started yesterday and runs past midnight as the ongoing one", () => {
    // 00:30 in Paris on 12 December; the night lab began at 23:00 the day before.
    const now = instant("2026-12-11T23:30:00Z")
    const nightLab = timed("night-lab", 0, 0, {
      startsAt: instant("2026-12-11T22:00:00Z"),
      endsAt: instant("2026-12-12T00:00:00Z"),
    })
    const morning = timed("morning", 0, 0, {
      startsAt: instant("2026-12-12T07:00:00Z"),
      endsAt: instant("2026-12-12T09:00:00Z"),
    })
    const snapshot = build([morning, nightLab], { now })
    expect(snapshot.events.map((e) => [e.uid, e.startsAt, e.endsAt])).toEqual([
      [
        "night-lab",
        instant("2026-12-11T22:00:00Z").getTime(),
        instant("2026-12-12T00:00:00Z").getTime(),
      ],
      [
        "morning",
        instant("2026-12-12T07:00:00Z").getTime(),
        instant("2026-12-12T09:00:00Z").getTime(),
      ],
    ])
  })

  it("orders the repeated fall-back hour by instant, not by wall clock (Paris, 31 Oct 2027)", () => {
    // 02:40 CEST happens BEFORE 02:10 CET; both read "02:xx" on a clock.
    const now = instant("2027-10-30T22:00:00Z")
    const second = timed("second-pass-0210", 0, 0, {
      startsAt: instant("2027-10-31T02:10:00+01:00"),
      endsAt: instant("2027-10-31T02:50:00+01:00"),
    })
    const first = timed("first-pass-0240", 0, 0, {
      startsAt: instant("2027-10-31T02:40:00+02:00"),
      endsAt: instant("2027-10-31T02:55:00+02:00"),
    })
    const snapshot = build([second, first], { now })
    expect(snapshot.events.map((e) => e.uid)).toEqual([
      "first-pass-0240",
      "second-pass-0210",
    ])
    // Epoch instants pass through untouched: the native side owns the zone.
    expect(snapshot.events[1]?.startsAt).toBe(
      instant("2027-10-31T01:10:00Z").getTime(),
    )
  })

  it("keeps a class spanning the spring-forward gap at its true one-hour length", () => {
    // 01:30 CET → 03:30 CEST on 28 March 2027 is one hour, not two.
    const now = instant("2027-03-27T23:00:00Z")
    const snapshot = build(
      [
        timed("gap", 0, 0, {
          startsAt: instant("2027-03-28T01:30:00+01:00"),
          endsAt: instant("2027-03-28T03:30:00+02:00"),
        }),
      ],
      { now },
    )
    const [event] = snapshot.events
    expect((event?.endsAt ?? 0) - (event?.startsAt ?? 0)).toBe(HOUR)
  })

  it("selects the 16 soonest from a 1,000-event semester, fast", () => {
    // A semester-sized, unsorted read: past, ongoing and far-future events mixed.
    const semester = Array.from({ length: 1_000 }, (_, index) => {
      const slot = (index * 7919) % 1_000 // deterministic shuffle
      return timed(`s${String(slot).padStart(4, "0")}`, slot - 100, slot - 99.5)
    })
    const started = performance.now()
    const snapshot = build(semester)
    const elapsed = performance.now() - started

    expect(snapshot.events).toHaveLength(WIDGET_SNAPSHOT_EVENT_LIMIT)
    // Slots 0–99 ended; slot 100 starts now; the next 16 follow in order.
    expect(snapshot.events.map((e) => e.uid)).toEqual(
      Array.from(
        { length: WIDGET_SNAPSHOT_EVENT_LIMIT },
        (_, index) => `s${String(100 + index).padStart(4, "0")}`,
      ),
    )
    expect(JSON.stringify(snapshot).length).toBeLessThan(8_000)
    // Generous for a slow CI runner; a quadratic regression blows well past it.
    expect(elapsed).toBeLessThan(250)
  })

  it("carries the student's subject name, emoji and color into the widget", () => {
    const override = buildSubjectOverride(
      {
        rawTitle: "CHIM101 - Chimie organique",
        customTitle: "Chimie",
        customColor: "#00897b",
        emoji: "🧪",
        note: undefined,
      },
      NOW,
    )
    if (override === null) throw new Error("override expected")
    const feed = [
      timed("chem", 1, 2, { title: "CHIM101 - Chimie organique" }),
      timed("math", 2, 3, { title: "Analyse", color: "#3949AB" }),
      timed("mine", 3, 4, {
        identity: { source: "personal", uid: "mine" },
        title: "CHIM101 - Chimie organique",
        color: "#F4511E",
      }),
    ]
    // The events seam applies overrides before the widget ever sees an event.
    const seen = withSubjectOverrides(feed, toSubjectOverrideMap([override]))
    const snapshot = build([...seen])

    expect(snapshot.events.map((e) => [e.uid, e.title, e.color])).toEqual([
      ["chem", "🧪 Chimie", "#00897B"],
      ["math", "Analyse", "#3949AB"],
      // A personal event titled like the course keeps its own look.
      ["mine", "CHIM101 - Chimie organique", "#F4511E"],
    ])
    // A subject edit must republish: it changes the content key.
    expect(widgetSnapshotContentKey(snapshot)).not.toBe(
      widgetSnapshotContentKey(build(feed)),
    )
  })
})

describe("widgetSnapshotContentKey", () => {
  it("ignores the publication time but not the content", () => {
    const first = build([timed("a", 1, 2)])
    const later = build([timed("a", 1, 2)], {
      now: new Date(NOW.getTime() + 60_000),
    })
    expect(widgetSnapshotContentKey({ ...later, events: first.events })).toBe(
      widgetSnapshotContentKey(first),
    )
    expect(widgetSnapshotContentKey(build([timed("b", 1, 2)]))).not.toBe(
      widgetSnapshotContentKey(first),
    )
  })
})
