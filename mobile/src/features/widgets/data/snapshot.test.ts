import type { CalendarEvent } from "@/features/calendar/data"
import type { ChecklistProgressMap } from "@/features/event-checklists"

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

  it("only shows what the events-source seam returns (hidden events are filtered there)", () => {
    const visible = [timed("shown", 1, 2)]
    expect(uids(visible)).toEqual(["shown"])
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
