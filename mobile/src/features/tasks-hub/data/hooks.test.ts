import { act, renderHook } from "@testing-library/react-native"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  type CalendarEvent,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import {
  add,
  findByEvent,
  remove,
  setChecked,
} from "@/features/event-checklists/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import {
  type SubjectOverride,
  toSubjectOverrideMap,
  useSubjectOverrideSnapshot,
} from "@/features/subject-customization/data"
import { recordUnknownError } from "@/firebase"
import { timedEvent } from "@/test-support/tasks-hub-fixtures"

import { useTaskActions, useTasksHub } from "./hooks"

// The hub hook joins the three tables through the @/db seam: a fake query
// builder records which table (and whether a projection) each live query reads,
// and the fake useLiveQuery answers from per-table rows. The calendar window
// read, the hidden set and the calendar list are their features' hooks, mocked
// at the barrel; the decoders and selectors run for real.

const mockZone = "Europe/Paris"
const ZONE = mockZone
const mockNow = new Date("2026-12-14T09:00:00Z")

type FakeQuery = { table?: unknown; projected: boolean }

const mockRows = {
  checklist: [] as unknown[],
  synced: [] as unknown[],
  personal: [] as unknown[],
  examTypes: [] as unknown[],
}
// Owner tables whose live query has not answered yet (updatedAt undefined).
const mockPending = new Set<"synced" | "personal">()
const mockFailed = new Set<"synced" | "personal">()

jest.mock("@/db", () => {
  const actual = jest.requireActual("@/db")
  const select = (fields?: unknown) => {
    const query: FakeQuery & Record<string, unknown> = {
      projected: fields !== undefined,
    }
    query.from = (table: unknown) => {
      query.table = table
      return query
    }
    query.where = () => query
    return query
  }
  return {
    ...actual,
    db: { select },
    newId: jest.fn(() => "new-uuid"),
    useLiveQuery: (query: FakeQuery) => {
      const owner =
        query.table === actual.personalEvents
          ? "personal"
          : query.table === actual.calendarEvents && !query.projected
            ? "synced"
            : undefined
      if (owner !== undefined && mockFailed.has(owner)) {
        return { data: [], error: new Error("read"), updatedAt: undefined }
      }
      if (owner !== undefined && mockPending.has(owner)) {
        return { data: [], error: undefined, updatedAt: undefined }
      }
      const rows =
        query.table === actual.checklistItems
          ? mockRows.checklist
          : query.table === actual.personalEvents
            ? mockRows.personal
            : query.projected
              ? mockRows.examTypes
              : mockRows.synced
      return { data: rows, error: undefined, updatedAt: new Date(0) }
    },
  }
})

jest.mock("@/features/calendar/data", () => ({
  ...jest.requireActual("@/features/calendar/data"),
  useCalendarClock: () => mockNow,
  useCalendarEventsSnapshot: jest.fn(),
}))
jest.mock("@/features/calendar-sources/data", () => ({
  useUserCalendarsSnapshot: jest.fn(),
}))
jest.mock("@/features/hidden-events/data", () => ({
  useHiddenEvents: jest.fn(),
}))
jest.mock("@/features/subject-customization/data", () => ({
  ...jest.requireActual("@/features/subject-customization/data"),
  useSubjectOverrideSnapshot: jest.fn(),
}))
jest.mock("@/features/settings/prefs", () => ({
  useDisplayZone: () => mockZone,
}))
jest.mock("@/features/event-checklists/data", () => ({
  ...jest.requireActual("@/features/event-checklists/data"),
  add: jest.fn(),
  findByEvent: jest.fn(),
  remove: jest.fn(),
  setChecked: jest.fn(),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const mockSnapshot = useCalendarEventsSnapshot as jest.Mock
const mockCalendars = useUserCalendarsSnapshot as jest.Mock
const mockHidden = useHiddenEvents as jest.Mock
const mockSubjects = useSubjectOverrideSnapshot as jest.Mock
const mockAdd = add as jest.Mock
const mockFindByEvent = findByEvent as jest.Mock
const mockSetChecked = setChecked as jest.Mock
const mockRemove = remove as jest.Mock
const mockRecord = recordUnknownError as jest.Mock

function syncedRow(
  uid: string,
  startsAt: string,
  endsAt: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    uid,
    title: `Class ${uid}`,
    color: "#112233",
    groupColor: "#112233",
    startsAt,
    endsAt,
    exportedAt: "2026-12-01T00:00:00.000Z",
    location: "Salle 204",
    description: null,
    allDay: false,
    teachers: "[]",
    tags: "[]",
    fields: null,
    type: "td",
    userCalendarId: "cal-1",
    ...overrides,
  }
}

function personalRow(uid: string, startsAt: string, endsAt: string) {
  return {
    uid,
    title: `Personal ${uid}`,
    color: "#445566",
    startsAt,
    endsAt,
    exportedAt: "2026-12-01T00:00:00.000Z",
    location: null,
    description: null,
  }
}

function itemRow(uuid: string, eventUid: string, isChecked = false) {
  return {
    uuid,
    eventUid,
    content: `Task ${uuid}`,
    isChecked,
    order: 1,
    createdAt: null,
    updatedAt: null,
    deletedAt: null,
  }
}

function snapshot(events: CalendarEvent[], ready = true) {
  return { events, ready }
}

beforeEach(() => {
  mockRows.checklist = []
  mockRows.synced = []
  mockRows.personal = []
  mockRows.examTypes = []
  mockPending.clear()
  mockFailed.clear()
  mockSubjects.mockReturnValue({
    map: new Map(),
    ready: true,
    signature: "",
  })
  mockSnapshot.mockReturnValue(snapshot([]))
  mockCalendars.mockReturnValue({
    calendars: [
      { id: "cal-1", visible: true },
      { id: "cal-off", visible: false },
    ],
    ready: true,
    revision: "1",
  })
  mockHidden.mockReturnValue({
    uidHiddenEvents: ["hidden-uid"],
    namedHiddenEvents: ["Hidden by name"],
  })
  for (const mock of [mockAdd, mockFindByEvent, mockSetChecked, mockRecord]) {
    mock.mockReset()
  }
})

describe("useTasksHub", () => {
  it("joins tasks to visible owners and buckets them", async () => {
    mockRows.checklist = [
      itemRow("overdue", "past"),
      itemRow("today", "today"),
      itemRow("personal", "mine"),
      itemRow("done", "today", true),
      itemRow("hidden-uid-task", "hidden-uid"),
      itemRow("hidden-name-task", "hidden-name"),
      itemRow("off-task", "off"),
      itemRow("orphan", "deleted"),
    ]
    mockRows.synced = [
      syncedRow("past", "2026-12-10T08:00:00Z", "2026-12-10T09:00:00Z"),
      syncedRow("today", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z"),
      syncedRow("hidden-uid", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z"),
      syncedRow("hidden-name", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z", {
        title: "Hidden by name",
      }),
      syncedRow("off", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z", {
        userCalendarId: "cal-off",
      }),
    ]
    mockRows.personal = [
      personalRow("mine", "2026-12-16T12:00:00Z", "2026-12-16T13:00:00Z"),
    ]

    const { result } = await renderHook(() => useTasksHub())

    expect(result.current.ready).toBe(true)
    expect(
      result.current.groups.open.map((bucket) => [
        bucket.key,
        bucket.tasks.map((task) => task.item.uuid),
      ]),
    ).toEqual([
      ["overdue", ["overdue"]],
      ["today", ["today"]],
      ["thisWeek", ["personal"]],
    ])
    expect(
      result.current.groups.completed.map((task) => task.item.uuid),
    ).toEqual(["done"])
    expect(result.current.summary).toMatchObject({
      overdue: 1,
      today: 1,
      open: 3,
    })
    expect(result.current.zone).toBe(ZONE)
  })

  it("joins a task to a legacy whitespace-padded personal owner by its trimmed uid", async () => {
    // The owner read matches trim(uid) (proved on real SQLite in
    // hooks.sqlite.test.ts); the join then keys the owner by the decoder's
    // trimmed id, so the task is not orphaned.
    mockRows.checklist = [itemRow("padded-task", "pers-1")]
    mockRows.personal = [
      personalRow("  pers-1  ", "2026-12-16T12:00:00Z", "2026-12-16T13:00:00Z"),
    ]

    const { result } = await renderHook(() => useTasksHub())

    expect(result.current.ready).toBe(true)
    const tasks = result.current.groups.open.flatMap((bucket) => bucket.tasks)
    expect(tasks.map((task) => task.item.uuid)).toEqual(["padded-task"])
    expect(tasks[0]!.owner.id).toBe("pers-1")
  })

  it("joins a legacy whitespace-padded checklist item to its owner", async () => {
    // legacy-migration can leave checklist_items.event_uid padded.
    mockRows.checklist = [itemRow("padded-item", "  pers-1  ")]
    mockRows.personal = [
      personalRow("pers-1", "2026-12-16T12:00:00Z", "2026-12-16T13:00:00Z"),
    ]

    const { result } = await renderHook(() => useTasksHub())

    const tasks = result.current.groups.open.flatMap((bucket) => bucket.tasks)
    expect(tasks.map((task) => task.item.uuid)).toEqual(["padded-item"])
    expect(tasks[0]!.item.eventUid).toBe("pers-1")
    expect(tasks[0]!.owner.id).toBe("pers-1")
  })

  it("lists exams from the server type and keywords, and the picker events", async () => {
    const typed = timedEvent(
      "typed",
      "2026-12-15T07:30:00Z",
      "2026-12-15T09:30:00Z",
      {
        title: "Bases de données",
      },
    )
    const keyword = timedEvent(
      "kw",
      "2026-12-17T07:30:00Z",
      "2026-12-17T09:30:00Z",
      {
        title: "Partiel Réseaux",
      },
    )
    const plain = timedEvent(
      "plain",
      "2026-12-14T12:00:00Z",
      "2026-12-14T13:00:00Z",
      {
        title: "TD Réseaux",
      },
    )
    mockSnapshot.mockReturnValue(snapshot([keyword, plain, typed]))
    mockRows.examTypes = [{ uid: "typed" }]

    const { result } = await renderHook(() => useTasksHub())

    expect(result.current.exams.map((exam) => exam.event.id)).toEqual([
      "typed",
      "kw",
    ])
    expect(result.current.exams[1]?.countdown).toEqual({
      kind: "days",
      days: 3,
    })
    expect(result.current.pickerEvents.map((event) => event.id)).toEqual([
      "plain",
      "typed",
      "kw",
    ])
    expect(result.current.summary.nextExam?.event.id).toBe("typed")
    // The window starts at Paris midnight and spans the upcoming window.
    const range = mockSnapshot.mock.lastCall?.[0]
    expect(range.from.toISOString()).toBe("2026-12-13T23:00:00.000Z")
    expect(range.civilFromDay).toBe("2026-12-14")
    expect(range.civilToDay).toBe("2027-01-13")
  })

  it("keeps a pinned picker event past the cap", async () => {
    const many = Array.from({ length: 45 }, (_, index) =>
      timedEvent(
        `e${String(index).padStart(2, "0")}`,
        "2026-12-15T08:00:00Z",
        "2026-12-15T09:00:00Z",
      ),
    )
    mockSnapshot.mockReturnValue(snapshot(many))
    const { result } = await renderHook(() =>
      useTasksHub({ pinnedEventUid: "e44" }),
    )
    expect(result.current.pickerEvents.at(-1)?.id).toBe("e44")
  })

  it("shows the custom subject on a task's owner, still read as an exam", async () => {
    const override: SubjectOverride = {
      normalizedKey: "partiel inf3042",
      rawTitle: "Partiel INF3042",
      customTitle: "Algorithmique",
      customColor: "#1565C0",
      emoji: undefined,
      note: undefined,
      updatedAt: new Date("2026-12-11T08:00:00Z"),
    }
    mockSubjects.mockReturnValue({
      map: toSubjectOverrideMap([override]),
      ready: true,
      signature: "s",
    })
    mockRows.checklist = [itemRow("t1", "exam")]
    mockRows.synced = [
      syncedRow("exam", "2026-12-15T08:00:00Z", "2026-12-15T10:00:00Z", {
        title: "Partiel INF3042",
      }),
    ]
    const { result } = await renderHook(() => useTasksHub())
    const owner = result.current.groups.open[0]?.tasks[0]?.owner
    expect(owner?.title).toBe("Algorithmique")
    expect(owner?.color).toBe("#1565C0")
    expect(owner?.originalTitle).toBe("Partiel INF3042")
  })

  it("is not ready until the subject overrides are read", async () => {
    mockSubjects.mockReturnValue({
      map: new Map(),
      ready: false,
      signature: "",
    })
    const { result } = await renderHook(() => useTasksHub())
    expect(result.current.ready).toBe(false)
  })

  it.each(["synced", "personal"] as const)(
    "is not ready while the %s owner query is in flight",
    async (table) => {
      mockRows.checklist = [itemRow("t1", "today")]
      mockRows.synced = [
        syncedRow("today", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z"),
      ]
      mockPending.add(table)
      const { result } = await renderHook(() => useTasksHub())
      expect(result.current.ready).toBe(false)
    },
  )

  it("does not wait on owner queries when no task exists", async () => {
    mockPending.add("synced")
    mockPending.add("personal")
    const { result } = await renderHook(() => useTasksHub())
    expect(result.current.ready).toBe(true)
  })

  it("settles when an owner query fails instead of loading forever", async () => {
    mockRows.checklist = [itemRow("t1", "today")]
    mockFailed.add("personal")
    const { result } = await renderHook(() => useTasksHub())
    expect(result.current.ready).toBe(true)
  })

  it("is not ready until the calendar window is", async () => {
    mockSnapshot.mockReturnValue(snapshot([], false))
    const { result } = await renderHook(() => useTasksHub())
    expect(result.current.ready).toBe(false)
  })
})

describe("useTaskActions", () => {
  it("ticks a task through the checklist repository", async () => {
    mockSetChecked.mockResolvedValue(undefined)
    const { result } = await renderHook(() => useTaskActions())
    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.setChecked("u-1", true)
    })
    expect(ok).toBe(true)
    expect(mockSetChecked).toHaveBeenCalledWith("u-1", true)
    expect(result.current.failed).toBe(false)
  })

  it("appends a trimmed task after the event's existing items", async () => {
    mockFindByEvent.mockResolvedValue([{ uuid: "a" }, { uuid: "b" }])
    mockAdd.mockResolvedValue(undefined)
    const { result } = await renderHook(() => useTaskActions())
    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.addTask("ev-1", "  Réviser le chapitre 3  ")
    })
    expect(ok).toBe(true)
    expect(mockFindByEvent).toHaveBeenCalledWith("ev-1")
    const item = mockAdd.mock.calls[0]?.[0]
    expect(item).toMatchObject({
      uuid: "new-uuid",
      eventUid: "ev-1",
      content: "Réviser le chapitre 3",
      isChecked: false,
      order: 3,
      deletedAt: undefined,
    })
    expect(item.createdAt).toBeInstanceOf(Date)
    expect(item.updatedAt).toBe(item.createdAt)
  })

  it("deletes a task, then restores it exactly as it was", async () => {
    mockRemove.mockResolvedValue(undefined)
    mockAdd.mockResolvedValue(undefined)
    const item = {
      uuid: "u-1",
      eventUid: "ev-1",
      content: "Rendre le TP",
      isChecked: false,
      order: 2,
      createdAt: new Date("2026-12-01T08:00:00Z"),
      updatedAt: new Date("2026-12-02T08:00:00Z"),
      deletedAt: undefined,
    }
    const { result } = await renderHook(() => useTaskActions())
    let removed: boolean | undefined
    let restored: boolean | undefined
    await act(async () => {
      removed = await result.current.removeTask("u-1")
    })
    expect(removed).toBe(true)
    expect(mockRemove).toHaveBeenCalledWith("u-1")
    await act(async () => {
      restored = await result.current.restoreTask(item)
    })
    expect(restored).toBe(true)
    expect(mockAdd).toHaveBeenCalledWith(item)
  })

  it("records a failed delete under its own context", async () => {
    mockRemove.mockRejectedValue(new Error("locked"))
    const { result } = await renderHook(() => useTaskActions())
    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.removeTask("u-1")
    })
    expect(ok).toBe(false)
    expect(mockRecord).toHaveBeenCalledWith(
      expect.any(Error),
      "tasks-hub/remove",
    )
    expect(result.current.failed).toBe(true)
  })

  it("records a failed write and flips the failure flag", async () => {
    mockFindByEvent.mockResolvedValue([])
    mockAdd.mockRejectedValue(new Error("disk full"))
    const { result } = await renderHook(() => useTaskActions())
    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.addTask("ev-1", "Task")
    })
    expect(ok).toBe(false)
    expect(mockRecord).toHaveBeenCalledWith(expect.any(Error), "tasks-hub/add")
    expect(result.current.failed).toBe(true)
  })
})
