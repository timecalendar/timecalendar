import { renderHook, waitFor } from "@testing-library/react-native"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import { usePersonalEventRowsInRange } from "@/features/personal-events"
import { recordError } from "@/firebase"

import {
  type DateRange,
  intersectsRange,
  uniqueByUid,
  useCalendarEvents,
  useCalendarEventsSnapshot,
} from "./events"
import { useSyncedEventRowsInRange } from "./sync/hooks"

jest.mock("@/features/personal-events", () => ({
  usePersonalEventRowsInRange: jest.fn(),
}))
jest.mock("@/features/hidden-events/data", () => ({
  useHiddenEvents: jest.fn(),
}))
jest.mock("@/features/calendar-sources/data", () => ({
  useUserCalendarsSnapshot: jest.fn(),
}))
jest.mock("./sync/hooks", () => ({
  useSyncedEventRowsInRange: jest.fn(),
}))
jest.mock("@/firebase", () => ({ recordError: jest.fn() }))
// The real pure wiring with a controllable snapshot of subject_overrides.
let mockSubjects: {
  map: Map<string, unknown>
  ready: boolean
  signature: string
  error?: Error | undefined
} = { map: new Map(), ready: true, signature: "" }
jest.mock("@/features/subject-customization/data", () => ({
  ...jest.requireActual("@/features/subject-customization/data/apply"),
  useSubjectOverrideSnapshot: () => mockSubjects,
}))

const mockPersonal = usePersonalEventRowsInRange as jest.Mock
const mockHidden = useHiddenEvents as jest.Mock
const mockCalendarSources = useUserCalendarsSnapshot as jest.Mock
const mockSynced = useSyncedEventRowsInRange as jest.Mock
const mockRecordError = recordError as jest.Mock

function syncedRow(overrides: Record<string, unknown> = {}) {
  return {
    uid: "sync-1",
    title: "Maths",
    color: "#112233",
    groupColor: "#112233",
    startsAt: "2026-09-14T08:00:00.000Z",
    endsAt: "2026-09-14T09:00:00.000Z",
    exportedAt: "2026-09-13T08:00:00.000Z",
    location: "B12",
    description: null,
    allDay: false,
    teachers: "[]",
    tags: "[]",
    fields: null,
    type: "cm",
    userCalendarId: "cal-1",
    ...overrides,
  }
}

function personalRow(overrides: Record<string, unknown> = {}) {
  return {
    uid: "personal-1",
    title: "Study",
    color: "#334455",
    startsAt: "2026-09-14T10:00:00.000Z",
    endsAt: "2026-09-14T11:00:00.000Z",
    exportedAt: "2026-09-13T08:00:00.000Z",
    location: null,
    description: null,
    ...overrides,
  }
}

const range = {
  from: new Date("2026-09-14T00:00:00.000Z"),
  to: new Date("2026-09-17T00:00:00.000Z"),
  civilFromDay: "2026-09-14",
  civilToDay: "2026-09-17",
}

beforeEach(() => {
  mockSubjects = { map: new Map(), ready: true, signature: "" }
  mockSynced.mockReturnValue({
    timedRows: [],
    dateOnlyRows: [],
    error: undefined,
    ready: true,
    revision: "sync-1",
  })
  mockPersonal.mockReturnValue({
    rows: [],
    error: undefined,
    ready: true,
    revision: "personal-1",
  })
  mockHidden.mockReturnValue({
    uidHiddenEvents: [],
    namedHiddenEvents: [],
  })
  mockCalendarSources.mockReturnValue({
    calendars: [{ id: "cal-1", visible: true }],
    ready: true,
    revision: "sources-1",
  })
  mockRecordError.mockClear()
})

describe("bounded calendar events seam", () => {
  it("dedupes legacy padded and trimmed uids on synced and personal rows", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow({ uid: "sync-1" })],
      dateOnlyRows: [
        syncedRow({ uid: " sync-1 " }),
        syncedRow({
          uid: "day-1 ",
          allDay: true,
          startsAt: "2026-09-15T00:00:00.000Z",
          endsAt: "2026-09-16T00:00:00.000Z",
        }),
      ],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    mockPersonal.mockReturnValue({
      rows: [
        personalRow({ uid: " personal-1" }),
        personalRow({ uid: "personal-1", title: "Duplicate" }),
      ],
      error: undefined,
      ready: true,
      revision: "personal-1",
    })

    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    expect(
      result.current.events.map(({ identity, title }) => ({ identity, title })),
    ).toEqual([
      { identity: { source: "synced", uid: "sync-1" }, title: "Maths" },
      { identity: { source: "synced", uid: "day-1" }, title: "Maths" },
      { identity: { source: "personal", uid: "personal-1" }, title: "Study" },
    ])
    expect(result.current.counts.accepted).toBe(3)
  })

  it("decodes synced, date-only, and personal rows with source identity", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow()],
      dateOnlyRows: [
        syncedRow({
          uid: "day-1",
          allDay: true,
          startsAt: "2026-09-15T00:00:00.000Z",
          endsAt: "2026-09-16T00:00:00.000Z",
        }),
      ],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    mockPersonal.mockReturnValue({
      rows: [personalRow()],
      error: undefined,
      ready: true,
      revision: "personal-1",
    })

    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    expect(
      result.current.events.map(({ kind, identity }) => ({ kind, identity })),
    ).toEqual([
      { kind: "timed", identity: { source: "synced", uid: "sync-1" } },
      { kind: "date-only", identity: { source: "synced", uid: "day-1" } },
      {
        kind: "timed",
        identity: { source: "personal", uid: "personal-1" },
      },
    ])
    expect(result.current.counts).toEqual({
      queriedSyncedTimed: 1,
      queriedSyncedDateOnly: 1,
      queriedPersonal: 1,
      accepted: 3,
      filtered: 0,
    })
  })

  it("filters cancelled, hidden, named, invisible, and deleted sources before projection", async () => {
    mockSynced.mockReturnValue({
      timedRows: [
        syncedRow({ uid: "kept" }),
        syncedRow({ uid: "cancelled", fields: '{"canceled":true}' }),
        syncedRow({ uid: "hidden" }),
        syncedRow({ uid: "named", title: "Secret" }),
        syncedRow({ uid: "invisible", userCalendarId: "cal-2" }),
        syncedRow({ uid: "deleted", userCalendarId: "cal-gone" }),
      ],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    mockPersonal.mockReturnValue({
      rows: [personalRow()],
      error: undefined,
      ready: true,
      revision: "personal-1",
    })
    mockHidden.mockReturnValue({
      uidHiddenEvents: ["hidden"],
      namedHiddenEvents: ["Secret"],
    })
    mockCalendarSources.mockReturnValue({
      calendars: [
        { id: "cal-1", visible: true },
        { id: "cal-2", visible: false },
      ],
      ready: true,
      revision: "sources-1",
    })

    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    expect(result.current.events.map(({ id }) => id)).toEqual([
      "kept",
      "personal-1",
    ])
    expect(result.current.counts).toEqual({
      queriedSyncedTimed: 6,
      queriedSyncedDateOnly: 0,
      queriedPersonal: 1,
      accepted: 7,
      filtered: 5,
    })
    expect(mockRecordError).not.toHaveBeenCalled()

    // The Agenda asks for the cancelled class, to draw it crossed out.
    const agenda = await renderHook(() =>
      useCalendarEventsSnapshot(range, { withCanceled: true }),
    )
    expect(
      agenda.result.current.events.map(({ id, canceled }) => [id, canceled]),
    ).toEqual([
      ["kept", false],
      ["cancelled", true],
      ["personal-1", false],
    ])
  })

  it("keeps a personal event that shares a hidden synced title or uid (G3-M12)", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow({ uid: "course", title: "Study" })],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    mockPersonal.mockReturnValue({
      rows: [personalRow({ title: "Study" })],
      error: undefined,
      ready: true,
      revision: "personal-1",
    })
    mockHidden.mockReturnValue({
      uidHiddenEvents: ["personal-1"],
      namedHiddenEvents: ["Study"],
    })
    mockCalendarSources.mockReturnValue({
      calendars: [{ id: "cal-1", visible: true }],
      ready: true,
      revision: "sources-1",
    })

    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    expect(result.current.events.map(({ id }) => id)).toEqual(["personal-1"])
  })

  it("isolates malformed siblings and emits aggregate-only diagnostics once per revision", async () => {
    mockSynced.mockReturnValue({
      timedRows: [
        syncedRow(),
        syncedRow({
          uid: "sentinel-uid",
          title: "sentinel-title",
          color: "sentinel-color",
          startsAt: "sentinel-start",
          endsAt: "sentinel-end",
          location: "sentinel-location",
          description: "sentinel-description",
          teachers: '["sentinel-teacher"]',
          tags: '[{"name":"sentinel-tag"}]',
          fields: '{"sentinel-field":true}',
          userCalendarId: "sentinel-calendar",
        }),
      ],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "snapshot-7",
    })
    const { result, rerender } = await renderHook(() =>
      useCalendarEventsSnapshot(range),
    )
    expect(result.current.events.map(({ id }) => id)).toEqual(["sync-1"])
    expect(result.current.rejectedCounts["invalid-start"]).toBe(1)
    await waitFor(() => expect(mockRecordError).toHaveBeenCalledTimes(1))
    expect(mockRecordError.mock.calls[0]?.[0].message).toBe(
      "calendar-row-rejected:invalid-start:1",
    )
    expect(mockRecordError).toHaveBeenCalledWith(
      expect.any(Error),
      "calendar-local-read",
    )
    expect(JSON.stringify(mockRecordError.mock.calls)).not.toContain("sentinel")
    await rerender({})
    expect(mockRecordError).toHaveBeenCalledTimes(1)
  })

  it("responds to visibility restore and range replacement", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow()],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    mockCalendarSources.mockReturnValue({
      calendars: [{ id: "cal-1", visible: false }],
      ready: true,
      revision: "sources-1",
    })
    let currentRange: DateRange = range
    const { result, rerender } = await renderHook(() =>
      useCalendarEvents(currentRange),
    )
    expect(result.current).toEqual([])

    mockCalendarSources.mockReturnValue({
      calendars: [{ id: "cal-1", visible: true }],
      ready: true,
      revision: "sources-2",
    })
    await rerender({})
    expect(result.current.map(({ id }) => id)).toEqual(["sync-1"])

    const later = {
      from: new Date("2026-09-20T00:00:00.000Z"),
      to: new Date("2026-09-21T00:00:00.000Z"),
    }
    currentRange = later
    await rerender({})
    expect(result.current).toEqual([])
    expect(mockSynced).toHaveBeenLastCalledWith({
      instant: later,
      civil: { fromDay: "2026-09-20", toDay: "2026-09-21" },
    })
  })

  it("waits for source visibility before completing initial or replacement snapshots", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow()],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    mockCalendarSources.mockReturnValue({
      calendars: [],
      ready: false,
      revision: "pending",
    })
    const { result, rerender } = await renderHook(() =>
      useCalendarEventsSnapshot(range),
    )
    expect(result.current.ready).toBe(false)
    expect(result.current.events).toEqual([])
    expect(result.current.revision).toBe("sync-1:personal-1:pending:")

    mockCalendarSources.mockReturnValue({
      calendars: [{ id: "cal-1", visible: true }],
      ready: true,
      revision: "sources-1",
    })
    await rerender({})
    expect(result.current.ready).toBe(true)
    expect(result.current.events.map(({ id }) => id)).toEqual(["sync-1"])

    mockCalendarSources.mockReturnValue({
      calendars: [],
      ready: false,
      revision: "pending",
    })
    await rerender({})
    expect(result.current.ready).toBe(false)
    expect(result.current.revision).toBe("sync-1:personal-1:pending:")
  })

  it("propagates a failed user_calendars read as the snapshot error", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow()],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    const failure = new Error("busy")
    mockCalendarSources.mockReturnValue({
      calendars: [],
      ready: true,
      error: failure,
      revision: "error",
    })
    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    // Every synced event is filtered out (no visible calendar): consumers must
    // see the error, not a clean empty list.
    expect(result.current.events).toEqual([])
    expect(result.current.error).toBe(failure)
  })

  it("propagates a failed subject_overrides read as the snapshot error", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow()],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    const failure = new Error("no such table")
    mockSubjects = {
      map: new Map(),
      ready: true,
      signature: "",
      error: failure,
    }
    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    // The snapshot still renders (feed titles), but reports the degraded read.
    expect(result.current.ready).toBe(true)
    expect(result.current.error).toBe(failure)
  })

  it("applies subject overrides to synced events after the hidden-name filter", async () => {
    mockSynced.mockReturnValue({
      timedRows: [
        syncedRow({ uid: "kept", title: "MATHS " }),
        syncedRow({ uid: "named", title: "Secret" }),
      ],
      dateOnlyRows: [],
      error: undefined,
      ready: true,
      revision: "sync-1",
    })
    mockPersonal.mockReturnValue({
      rows: [personalRow({ title: "Maths" })],
      error: undefined,
      ready: true,
      revision: "personal-1",
    })
    mockHidden.mockReturnValue({
      uidHiddenEvents: [],
      namedHiddenEvents: ["Secret"],
    })
    mockCalendarSources.mockReturnValue({
      calendars: [{ id: "cal-1", visible: true }],
      ready: true,
      revision: "sources-1",
    })
    const override = (key: string, customTitle: string) => ({
      normalizedKey: key,
      rawTitle: key,
      customTitle,
      customColor: "#1565C0",
      emoji: "📐",
      note: undefined,
      updatedAt: new Date("2026-12-11T08:00:00.000Z"),
    })
    mockSubjects = {
      map: new Map([
        ["maths", override("maths", "Mathématiques")],
        ["secret", override("secret", "Visible?")],
      ]),
      ready: true,
      signature: "maths@1|secret@1",
    }

    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    expect(
      result.current.events.map(({ id, title, color }) => [id, title, color]),
    ).toEqual([
      ["kept", "📐 Mathématiques", "#1565C0"],
      // A personal event titled like a course keeps its own title and color.
      ["personal-1", "Maths", "#334455"],
    ])
    expect(result.current.revision).toBe(
      "sync-1:personal-1:sources-1:maths@1|secret@1",
    )
  })

  it("is not ready until the subject overrides are read", async () => {
    mockSubjects = { map: new Map(), ready: false, signature: "" }
    const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
    expect(result.current.ready).toBe(false)
  })

  // The screens draw at each minute, and compute their range again each time.
  const sameTimes = (): DateRange => ({
    ...range,
    from: new Date(range.from),
    to: new Date(range.to),
  })

  it("keeps the same list while nothing it is made of changes", async () => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow()],
      dateOnlyRows: [],
      ready: true,
      revision: "sync-1",
    })
    const { result, rerender } = await renderHook(() =>
      useCalendarEventsSnapshot(sameTimes()),
    )
    const first = result.current.events
    expect(first).toHaveLength(1)

    await rerender({})
    expect(result.current.events).toBe(first)
  })

  const course = {
    normalizedKey: "maths",
    rawTitle: "Maths",
    customTitle: "Algebra",
    customColor: "#1565C0",
    emoji: undefined,
    note: undefined,
    updatedAt: new Date("2026-12-11T08:00:00.000Z"),
  }
  it.each<[string, () => void, string[]]>([
    [
      "a class",
      () =>
        mockSynced.mockReturnValue({
          timedRows: [syncedRow({ title: "Physics" })],
          dateOnlyRows: [],
          ready: true,
          revision: "sync-2",
        }),
      ["Physics", "Study"],
    ],
    [
      "a day without hours",
      () =>
        mockSynced.mockReturnValue({
          timedRows: [],
          dateOnlyRows: [
            syncedRow({
              title: "Holiday",
              allDay: true,
              startsAt: "2026-09-15T00:00:00.000Z",
              endsAt: "2026-09-16T00:00:00.000Z",
            }),
          ],
          ready: true,
          revision: "sync-2",
        }),
      ["Holiday", "Study"],
    ],
    [
      "a personal event",
      () =>
        mockPersonal.mockReturnValue({
          rows: [personalRow({ title: "Gym" })],
          ready: true,
          revision: "personal-2",
        }),
      ["Maths", "Gym"],
    ],
    [
      "a hidden class",
      () =>
        mockHidden.mockReturnValue({
          uidHiddenEvents: ["sync-1"],
          namedHiddenEvents: [],
        }),
      ["Study"],
    ],
    [
      "a hidden subject",
      () =>
        mockHidden.mockReturnValue({
          uidHiddenEvents: [],
          namedHiddenEvents: ["Maths"],
        }),
      ["Study"],
    ],
    [
      "a calendar",
      () =>
        mockCalendarSources.mockReturnValue({
          calendars: [{ id: "cal-1", visible: false }],
          ready: true,
          revision: "sources-2",
        }),
      ["Study"],
    ],
    [
      "a subject",
      () => {
        mockSubjects = {
          map: new Map([["maths", course]]),
          ready: true,
          signature: "maths@1",
        }
      },
      ["Algebra", "Study"],
    ],
  ])("shows a change of %s at once", async (_, change, titles) => {
    mockSynced.mockReturnValue({
      timedRows: [syncedRow()],
      dateOnlyRows: [],
      ready: true,
      revision: "sync-1",
    })
    mockPersonal.mockReturnValue({
      rows: [personalRow()],
      ready: true,
      revision: "personal-1",
    })
    const { result, rerender } = await renderHook(() =>
      useCalendarEventsSnapshot(sameTimes()),
    )
    const shown = () => result.current.events.map(({ title }) => title)
    expect(shown()).toEqual(["Maths", "Study"])

    change()
    await rerender({})
    expect(shown()).toEqual(titles)
  })

  it("uses distinct instant and civil intersection semantics", () => {
    const dateOnly = {
      version: 1,
      kind: "date-only",
      allDay: true,
      identity: { source: "synced", uid: "day" },
      id: "day",
      title: "Holiday",
      color: "#112233",
      startsAt: new Date("2026-09-14T00:00:00.000Z"),
      endsAt: new Date("2026-09-15T00:00:00.000Z"),
      startDay: "2026-09-14",
      endDay: "2026-09-15",
      location: undefined,
      description: undefined,
      teachers: [],
      tags: [],
      canceled: false,
      userCalendarId: "cal-1",
    } as const
    expect(intersectsRange(dateOnly, range)).toBe(true)
    expect(
      intersectsRange(dateOnly, {
        from: new Date("2026-09-15T00:00:00.000Z"),
        to: new Date("2026-09-16T00:00:00.000Z"),
      }),
    ).toBe(false)

    const point = {
      ...dateOnly,
      kind: "timed",
      allDay: false,
      startsAt: range.from,
      endsAt: range.from,
    } as const
    expect(intersectsRange(point, range)).toBe(true)
    expect(
      intersectsRange(
        { ...point, startsAt: range.to, endsAt: range.to },
        range,
      ),
    ).toBe(false)
  })
})

describe("uniqueByUid", () => {
  it("keeps the first row per trimmed uid and passes blank uids through", () => {
    expect(
      uniqueByUid([
        { uid: "a", n: 1 },
        { uid: " a ", n: 2 },
        { uid: "  ", n: 3 },
        { uid: "b", n: 4 },
      ]),
    ).toEqual([
      { uid: "a", n: 1 },
      { uid: "b", n: 4 },
      { uid: "  ", n: 3 },
    ])
  })
})
