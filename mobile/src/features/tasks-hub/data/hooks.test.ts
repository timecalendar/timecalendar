/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"

import { calendarEvents, checklistItems, db, eq, personalEvents } from "@/db"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  type CalendarEvent,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import { saveTaskOwnersAtStart } from "@/features/event-checklists/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import {
  type SubjectOverride,
  toSubjectOverrideMap,
  useSubjectOverrideSnapshot,
} from "@/features/subject-customization/data"
import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  insertCalendars,
  insertOldTask,
  ownerOf,
  readTaskRows,
  screensToFollow,
} from "@/test-support/task-database"
import { timedEvent } from "@/test-support/tasks-hub-fixtures"

import {
  type TaskActions,
  type TasksHubOptions,
  useTask,
  useTaskActions,
  useTasksHub,
} from "./hooks"

// The tasks, their classes and their events are read from a real SQLite. The calendar
// window read, the hidden set and the calendar list are their features' hooks, mocked
// at the barrel; the decoders and selectors run for real.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))

const mockZone = "Europe/Paris"
const ZONE = mockZone
const mockNow = new Date("2026-12-14T09:00:00Z")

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
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const mockSnapshot = useCalendarEventsSnapshot as jest.Mock
const mockCalendars = useUserCalendarsSnapshot as jest.Mock
const mockHidden = useHiddenEvents as jest.Mock
const mockSubjects = useSubjectOverrideSnapshot as jest.Mock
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

type SeedTask = [uuid: string, eventUid: string, isChecked: boolean]

const itemRow = (
  uuid: string,
  eventUid: string,
  isChecked = false,
): SeedTask => [uuid, eventUid, isChecked]

function seedTasks(tasks: SeedTask[]): void {
  for (const [index, [uuid, eventUid, isChecked]] of tasks.entries()) {
    insertOldTask(uuid, eventUid, index + 1)
    if (isChecked)
      db.update(checklistItems)
        .set({ isChecked })
        .where(eq(checklistItems.uuid, uuid))
        .run()
  }
}

const seedClasses = (rows: ReturnType<typeof syncedRow>[]) =>
  void db.insert(calendarEvents).values(rows).run()

const seedEvents = (rows: ReturnType<typeof personalRow>[]) =>
  void db.insert(personalEvents).values(rows).run()

/** The hub of an app that just started on these rows. */
function renderHub(options?: TasksHubOptions) {
  saveTaskOwnersAtStart()
  return renderHook(() => useTasksHub(options))
}

function snapshot(events: CalendarEvent[], ready = true) {
  return { events, ready, stored: { rows: [], marks: [] } }
}

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  insertCalendars("cal-1")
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
  mockRecord.mockReset()
})

describe("useTasksHub", () => {
  it("joins tasks to visible owners and buckets them", async () => {
    seedTasks([
      itemRow("overdue", "past"),
      itemRow("today", "today"),
      itemRow("personal", "mine"),
      itemRow("done", "today", true),
      itemRow("hidden-uid-task", "hidden-uid"),
      itemRow("hidden-name-task", "hidden-name"),
      itemRow("off-task", "off"),
      itemRow("orphan", "deleted"),
    ])
    seedClasses([
      syncedRow("past", "2026-12-10T08:00:00Z", "2026-12-10T09:00:00Z"),
      syncedRow("today", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z"),
      syncedRow("hidden-uid", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z"),
      syncedRow("hidden-name", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z", {
        title: "Hidden by name",
      }),
      syncedRow("off", "2026-12-14T12:30:00Z", "2026-12-14T14:00:00Z", {
        userCalendarId: "cal-off",
      }),
    ])
    seedEvents([
      personalRow("mine", "2026-12-16T12:00:00Z", "2026-12-16T13:00:00Z"),
    ])

    const { result } = await renderHub()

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
    // Those of a hidden class come back with it: they did not lose it.
    expect(
      result.current.groups.withoutClass.map((task) => task.item.uuid),
    ).toEqual(["orphan"])
    expect(result.current.summary).toMatchObject({
      overdue: 1,
      today: 1,
      open: 4,
    })
    expect(result.current.zone).toBe(ZONE)
  })

  it("joins a task to a legacy whitespace-padded personal owner by its trimmed uid", async () => {
    seedTasks([itemRow("padded-task", "pers-1")])
    seedEvents([
      personalRow("  pers-1  ", "2026-12-16T12:00:00Z", "2026-12-16T13:00:00Z"),
    ])

    const { result } = await renderHub()

    expect(result.current.ready).toBe(true)
    const tasks = result.current.groups.open.flatMap((bucket) => bucket.tasks)
    expect(tasks.map((task) => task.item.uuid)).toEqual(["padded-task"])
    expect(tasks[0]!.owner.id).toBe("pers-1")
  })

  it("joins a legacy whitespace-padded checklist item to its owner", async () => {
    // legacy-migration can leave checklist_items.event_uid padded.
    seedTasks([itemRow("padded-item", "  pers-1  ")])
    seedEvents([
      personalRow("pers-1", "2026-12-16T12:00:00Z", "2026-12-16T13:00:00Z"),
    ])

    const { result } = await renderHub()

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
    seedClasses([
      syncedRow("typed", "2026-12-15T07:30:00Z", "2026-12-15T09:30:00Z", {
        type: "exam",
      }),
    ])

    const { result } = await renderHub()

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
    const { result } = await renderHub({ pinnedEventUid: "e44" })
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
    seedTasks([itemRow("t1", "exam")])
    seedClasses([
      syncedRow("exam", "2026-12-15T08:00:00Z", "2026-12-15T10:00:00Z", {
        title: "Partiel INF3042",
      }),
    ])
    const { result } = await renderHub()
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
    const { result } = await renderHub()
    expect(result.current.ready).toBe(false)
  })

  it("is not ready until the calendar window is", async () => {
    mockSnapshot.mockReturnValue(snapshot([], false))
    const { result } = await renderHub()
    expect(result.current.ready).toBe(false)
  })
})

describe("useTaskActions", () => {
  const LOST = "lost"

  /** Runs one edit as a screen does, and gives its answer. */
  async function edit<T>(run: (actions: TaskActions) => Promise<T>) {
    const { result } = await renderHook(() => useTaskActions())
    let answer: T | undefined
    await act(async () => {
      answer = await run(result.current)
      await screensToFollow()
    })
    return { answer, failed: result.current.failed }
  }

  beforeEach(() => {
    seedClasses([
      syncedRow("ev-1", "2026-12-15T08:00:00Z", "2026-12-15T10:00:00Z"),
    ])
    seedTasks([itemRow("a", "ev-1"), itemRow(LOST, "gone")])
    saveTaskOwnersAtStart()
  })

  it("ticks a task", async () => {
    const { answer, failed } = await edit((actions) =>
      actions.setChecked("a", true),
    )
    expect(answer).toBe(true)
    expect(failed).toBe(false)
    expect(readTaskRows().get("a")?.isChecked).toBe(true)
  })

  it("adds a trimmed task after those of the class", async () => {
    await edit((actions) =>
      actions.addTask("ev-1", "  Réviser le chapitre 3  "),
    )
    const added = [...readTaskRows().values()].find(
      ({ content }) => content === "Réviser le chapitre 3",
    )
    expect(added).toMatchObject({ eventUid: "ev-1", order: 2 })
  })

  it("deletes a task, then puts it back as it was", async () => {
    const before = readTaskRows().get("a")
    const { answer } = await edit((actions) => actions.removeTask("a"))
    expect(readTaskRows().has("a")).toBe(false)
    await edit((actions) => actions.undoEdit(answer!))
    expect(readTaskRows().get("a")).toMatchObject({
      content: before!.content,
      owner: before!.owner,
      createdAt: before!.createdAt,
    })
  })

  it("changes the text of a task without a class, which stays there", async () => {
    await edit((actions) =>
      actions.changeTask(LOST, { content: " Rendre le TP " }),
    )
    expect(readTaskRows().get(LOST)?.content).toBe("Rendre le TP")
    expect(ownerOf(LOST)).toEqual({ classId: "gone" })
  })

  it("attaches a task to a class, and takes the text and the class back at once", async () => {
    const { result } = await renderHook(() => useTask(LOST))
    const { answer } = await edit((actions) =>
      actions.changeTask(LOST, { content: "Rendre le TP", eventUid: "ev-1" }),
    )
    expect(ownerOf(LOST)).toMatchObject({ class: { uid: "ev-1" } })
    expect(result.current).toMatchObject({
      eventUid: "ev-1",
      content: "Rendre le TP",
    })
    await edit((actions) => actions.undoEdit(answer!))
    expect(ownerOf(LOST)).toEqual({ classId: "gone" })
    expect(result.current?.content).toBe("Task lost")
  })

  it("records a write that failed under the name of the edit, and says so", async () => {
    database.onExecute = (source) => {
      if (/^(insert|update|delete)/iu.test(source)) throw new Error("disk full")
    }
    const edits = {
      setChecked: (actions: TaskActions) => actions.setChecked("a", true),
      add: (actions: TaskActions) => actions.addTask("ev-1", "Task"),
      change: (actions: TaskActions) =>
        actions.changeTask(LOST, { eventUid: "ev-1" }),
      remove: (actions: TaskActions) => actions.removeTask("a"),
    }
    for (const [name, run] of Object.entries(edits)) {
      const { answer, failed } = await edit<unknown>(run)
      expect(answer).toBeFalsy()
      expect(failed).toBe(true)
      expect(mockRecord).toHaveBeenLastCalledWith(
        expect.any(Error),
        `tasks-hub/${name}`,
      )
    }
  })
})
