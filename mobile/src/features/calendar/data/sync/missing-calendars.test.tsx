/** @jest-environment ./jest/node-environment.js */

import { act, renderHook, waitFor } from "@testing-library/react-native"
import { getIdOnlyMarkKey } from "@timecalendar/client-core/classes"

import { customFetch } from "@/api/mutator"
import {
  calendarEvents,
  checklistItems,
  classMarks,
  db,
  eq,
  personalEvents,
  syncState,
  syncStorage,
  userCalendars,
  writeStudentEdits,
} from "@/db"
import {
  addAgain,
  findAll,
  isAvailableAgain,
  markRefreshProblemsRead,
  nameToShare,
  remove,
  setVisible,
  updateName,
  upsert,
  useRefreshProblems,
  type UserCalendar,
} from "@/features/calendar-sources/data/user-calendars"
import { useCalendarImportResult } from "@/features/calendar-sources/ui/use-calendar-import-result"
import { useEventDetails } from "@/features/calendar/data/event-details"
import { readCalendarEvents } from "@/features/calendar/data/events"
import { eventRoute, eventUidFromParam } from "@/features/calendar/data/routes"
import {
  toClassShown,
  toPickedClass,
} from "@/features/calendar/data/shown-class"
import { hideClass, startClassMarks } from "@/features/class-marks/data"
import { addTask } from "@/features/event-checklists/data/repository"
import {
  countTasksOnlyOn,
  loadTasks,
} from "@/features/event-checklists/data/tasks"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { marksOfToday } from "@/test-support/class-marks-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { createTestQueryClient } from "@/test-support/query-client"
import { refreshAnswer } from "@/test-support/refresh-answer"
import { applyToPhone, readQueue, signIn } from "@/test-support/sync-memory"
import {
  insertOldTask,
  insertPersonalEvent,
  ownerOf,
} from "@/test-support/task-database"

import {
  type CalendarSyncOutcome,
  resetCalendarSyncCoordinatorForTests,
  useSyncCalendars,
} from "./sync"

// A calendar that the server no longer has, from the answer to a refresh to the rows of
// a real SQLite. Only the network is a stand-in.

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
jest.mock("@/api/mutator", () => ({
  ...jest.requireActual<object>("@/api/mutator"),
  customFetch: jest.fn(),
}))
jest.mock("@/features/activity", () => ({ refreshNewestPage: jest.fn() }))

const mockFetch = customFetch as jest.Mock
const queries = createTestQueryClient()
let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  resetCalendarSyncCoordinatorForTests()
  mockFetch.mockReset()
})

afterEach(() => queries.clear())

/** The school gave the classes a minute ago. */
const READ_AT = new Date(Date.now() - 60_000).toISOString()

const calendar = (id: string, name = `Name ${id}`): UserCalendar => ({
  id,
  token: `token-${id}`,
  name,
  schoolName: "School",
  schoolId: undefined,
  lastUpdatedAt: new Date(READ_AT),
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
  visible: true,
})

/** The calendar as the server sends it, with these classes. */
const sent = (
  id: string,
  uids: string[],
  name = `Name ${id}`,
  lastUpdatedAt = READ_AT,
) => ({
  calendar: { id, token: `token-${id}`, name, lastUpdatedAt },
  events: uids.map((uid) => ({
    uid,
    title: `Class ${uid}`,
    type: "cm",
    color: "#1E88E5",
    groupColor: "#0D47A1",
    startsAt: "2027-01-12T09:00:00.000Z",
    endsAt: "2027-01-12T10:30:00.000Z",
    location: "A1",
    allDay: false,
    description: null,
    teachers: [],
    tags: [],
    fields: null,
    exportedAt: "2027-01-10T08:00:00.000Z",
  })),
})

async function refresh(answer: unknown): Promise<CalendarSyncOutcome> {
  if (answer instanceof Error) mockFetch.mockRejectedValueOnce(answer)
  else mockFetch.mockResolvedValueOnce(answer)
  const { result, unmount } = await renderHook(() => useSyncCalendars(), {
    wrapper: queries.wrapper,
  })
  let outcome!: CalendarSyncOutcome
  await act(async () => {
    outcome = await result.current.sync()
  })
  await unmount()
  return outcome
}

const READY = { status: "events-ready", metadata: "current" }

/** The classes of each calendar. */
const classes = () => {
  const byCalendar: Record<string, string[]> = {}
  for (const { userCalendarId, uid } of db.select().from(calendarEvents).all())
    (byCalendar[userCalendarId] ??= []).push(uid)
  for (const uids of Object.values(byCalendar)) uids.sort()
  return byCalendar
}

const rowOf = (id: string) =>
  db.select().from(userCalendars).where(eq(userCalendars.id, id)).get()!

const missingIds = async () =>
  (await findAll())
    .filter(({ unavailableSince }) => unavailableSince)
    .map(({ id }) => id)

const subscriptionOf = (id: string) => rowOf(id).subscriptionId!

/** The phone holds these calendars, each with the class "<id>-old". */
async function hold(...ids: string[]) {
  for (const id of ids) await upsert(calendar(id))
  await refresh(refreshAnswer(ids.map((id) => sent(id, [`${id}-old`]))))
}

/** This phone holds the data of an account, or did until the student signed out. */
const joinAccount = (status: "on" | "kept" = "on") =>
  db
    .insert(syncState)
    .values({ id: 1, memory: JSON.stringify({ status }) })
    .run()

const visibleClasses = () =>
  readCalendarEvents(
    { from: new Date("2027-01-12"), to: new Date("2027-01-13") },
    marksOfToday(),
  )

describe("two subscriptions supplying the same classes", () => {
  const older = ["one", "two", "three", "four"]
  it.each([
    ["identical", older, false],
    ["one shared", ["one", "five", "six", "seven"], false],
    ["disjoint", ["five", "six", "seven", "eight"], false],
    ["reverse", older, true],
  ] as const)(
    "shows all four visible classes (%s)",
    async (_, newer, reverse) => {
      await upsert(calendar("old"))
      await upsert(calendar("new"))
      await setVisible(reverse ? "old" : "new", false)
      const answer = refreshAnswer([
        sent("new", [...newer]),
        sent("old", older),
      ])
      await expect(refresh(answer)).resolves.toMatchObject(READY)
      expect(
        visibleClasses()
          .map(({ id }) => id)
          .sort(),
      ).toEqual([...older].sort())
    },
  )
  async function pair() {
    await upsert(calendar("old"))
    await upsert(calendar("new"))
    const first = sent("new", ["one"])
    first.events[0]!.location = "B2"
    return [first, sent("old", ["one"])] as const
  }

  it("changes rooms, details and the task's class offline, including while details stay open", async () => {
    const feeds = await pair()
    insertOldTask("t", "one")
    await refresh(refreshAnswer(feeds))
    const { result, unmount } = await renderHook(() => useEventDetails("one"))
    await waitFor(() => expect(result.current.event?.location).toBe("B2"))
    expect(result.current.subjectOccurrenceCount).toBe(1)
    for (const [newer, older, room] of [
      [false, true, "A1"],
      [true, false, "B2"],
      [false, false, null],
      [true, true, "B2"],
    ] as const) {
      await act(async () => {
        await setVisible("new", newer)
        await setVisible("old", older)
      })
      expect(visibleClasses().map(({ location }) => location)).toEqual(
        room ? [room] : [],
      )
      expect(loadTasks().byEvent.get("one")).toHaveLength(1)
      expect(loadTasks().classRows.map(({ location }) => location)).toEqual([
        room ?? "B2",
      ])
      await waitFor(() =>
        expect(result.current.event?.location).toBe(room ?? "B2"),
      )
    }
    await unmount()
    hideClass("one")
    await setVisible("new", false)
    expect(visibleClasses()).toHaveLength(0)
    expect(marksOfToday().uidHiddenEvents).toEqual(["one"])
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("keeps separate meetings and routes tasks and marks by the original identity", async () => {
    const [first, second] = await pair()
    first.events[0]!.startsAt = "2027-01-12T10:00:00.000Z"
    first.events[0]!.title = "Biology"
    await refresh(refreshAnswer([first, second]))
    const events = visibleClasses()
    expect(new Set(events.map(({ id }) => id)).size).toBe(2)
    const earlier = events.find(({ location }) => location === "A1")!
    const later = events.find(({ location }) => location === "B2")!
    const task = addTask(toPickedClass(later), "Prepare")
    const other = addTask(earlier.id, "Read")
    expect(ownerOf(task)).toMatchObject({
      class: { uid: "one", calendarId: "new" },
    })
    hideClass(toClassShown(later))
    await refresh(refreshAnswer([second, first]))
    expect(visibleClasses().map(({ id }) => id)).toEqual([earlier.id])
    const book = loadTasks()
    expect(book.byEvent.get(earlier.id)?.map(({ item }) => item.uuid)).toEqual([
      other,
    ])
    const taskDate = book.byEvent.get(later.id)![0]!.item
    expect(taskDate.uuid).toBe(task)
    const path = String(eventRoute({ uid: taskDate.eventUid }))
    const uid = eventUidFromParam(path.split("/").at(-1))
    const { result, unmount } = await renderHook(() => useEventDetails(uid))
    await waitFor(() => expect(result.current.event?.location).toBe("B2"))
    expect(result.current.event?.startsAt).toEqual(later.startsAt)
    await unmount()
    await setVisible("new", false)
    expect(visibleClasses().map(({ id }) => id)).toEqual([earlier.id])
    await remove("new")
    expect(
      loadTasks()
        .byEvent.get(earlier.id)
        ?.map(({ item }) => item.uuid),
    ).toEqual([other])
  })

  it("waits while two times disagree, then takes a copy when they agree", async () => {
    const [first, second] = await pair()
    insertOldTask("t", "one")
    const moved = sent("old", ["one"])
    moved.events[0]!.startsAt = "2027-01-12T10:00:00.000Z"
    await refresh(refreshAnswer([first, moved]))
    expect(visibleClasses()).toHaveLength(2)
    expect(ownerOf("t")).toBeNull()
    await refresh(refreshAnswer([second, first]))
    expect(visibleClasses().map(({ id }) => id)).toEqual(["one"])
    expect(ownerOf("t")).toMatchObject({
      class: { uid: "one", calendarId: "old" },
    })
  })

  it.each(["moveCalendar", "remove"] as const)(
    "never hands an ambiguous legacy task to the survivor of an account %s",
    async (operation) => {
      const [first, second] = await pair()
      second.events[0]!.title = "Something else"
      insertOldTask("t", "one")
      await refresh(refreshAnswer([first, second]))
      await signIn()
      const from = subscriptionOf("new")
      await applyToPhone(
        operation === "remove"
          ? { do: "remove", kind: "calendar", record: from }
          : { do: "moveCalendar", from, to: subscriptionOf("old") },
      )
      await refresh(refreshAnswer([second]))
      expect(ownerOf("t")).toEqual({ classId: "one" })
      expect(loadTasks().byEvent.size).toBe(0)
    },
  )

  it("keeps a waiting mark on its original class when the school reuses the id", async () => {
    const [first, second] = await pair()
    hideClass("one")
    await refresh(refreshAnswer([first], { unsaved: ["token-old"] }))
    const changed = sent("new", ["one", "renamed"])
    changed.events[0]!.title = "Other class"
    changed.events[0]!.startsAt = "2027-01-12T10:00:00.000Z"
    changed.events[1]!.title = "Class one"
    second.events = []
    await refresh(refreshAnswer([changed, second]))
    expect(marksOfToday().uidHiddenEvents).toEqual(["renamed"])
    expect(visibleClasses().map(({ id }) => id)).toEqual(["one"])
  })

  it.each(["on phone", "from account", "on refresh"] as const)(
    "never hides a different class after losing a candidate %s",
    async (how) => {
      const [first, second] = await pair()
      second.events[0]!.title = "Something else"
      hideClass("one")
      await refresh(refreshAnswer([first, second]))
      expect(visibleClasses()).toHaveLength(2)
      if (how === "from account") {
        await signIn()
        await applyToPhone({
          do: "remove",
          kind: "calendar",
          record: subscriptionOf("new"),
        })
      } else if (how === "on phone") await remove("new")
      first.events = []
      const reply = refreshAnswer(
        how === "on refresh" ? [first, second] : [second],
      )
      await refresh(reply)
      await refresh(reply)
      expect(visibleClasses().map(({ id }) => id)).toEqual(["one"])
      expect(db.select().from(classMarks).get()).toMatchObject({
        hidden: true,
        class: null,
      })
    },
  )

  it.each(["remove", "moveCalendar"] as const)(
    "leaves an ambiguous id-only exam mark unassigned after account %s",
    async (how) => {
      const [first, second] = await pair()
      second.events[0]!.title = "Something else"
      await signIn()
      await applyToPhone({
        do: "put",
        kind: "classMark",
        record: getIdOnlyMarkKey("one")!,
        fields: { exam: "yes" },
      })
      await refresh(refreshAnswer([first, second]))
      const from = subscriptionOf("new")
      await applyToPhone(
        how === "remove"
          ? { do: "remove", kind: "calendar", record: from }
          : { do: "moveCalendar", from, to: subscriptionOf("old") },
      )
      await refresh(refreshAnswer([second]))
      expect(marksOfToday().forcedUids).toEqual([])
      expect(db.select().from(classMarks).get()).toMatchObject({
        class: null,
        exam: "forced",
      })
    },
  )

  it.each(["on phone", "from account"] as const)(
    "remembers a pending class before its calendar goes away %s",
    async (how) => {
      const [first, second] = await pair()
      second.events[0]!.title = "Something else"
      // Same id and start would match a saved class by rule 4 after removal.
      second.events[0]!.startsAt = "2027-01-12T10:00:00.000Z"
      hideClass("one")
      insertOldTask("t", "one")
      await refresh(refreshAnswer([first], { unsaved: ["token-old"] }))
      if (how === "on phone") await remove("new")
      else {
        await signIn()
        await applyToPhone({
          do: "remove",
          kind: "calendar",
          record: subscriptionOf("new"),
        })
      }
      await refresh(refreshAnswer([second]))
      expect(ownerOf("t")).toMatchObject({ class: { title: "Class one" } })
      expect(db.select().from(classMarks).get()?.class).toContain("Class one")
      expect(visibleClasses().map(({ id }) => id)).toEqual(["one"])
    },
  )

  it.each(["on", "kept", "deleted", null] as const)(
    "repairs a pending copy when removing its calendar with account status %s",
    async (status) => {
      const [first, second] = await pair()
      insertOldTask("t", "one")
      hideClass("one")
      await refresh(refreshAnswer([first], { unsaved: ["token-old"] }))
      expect(ownerOf("t")).toBeNull()
      if (status) await signIn({ status })
      await applyToPhone({
        do: "remove",
        kind: "calendar",
        record: subscriptionOf("new"),
      })
      await refresh(refreshAnswer([second]))
      expect(ownerOf("t")).toMatchObject({ class: { title: "Class one" } })
      expect((await readQueue()).toSorted()).toEqual(
        !status || status === "deleted"
          ? []
          : [
              "set classMark " + getIdOnlyMarkKey("one") + " class",
              "set task t owner",
            ],
      )
    },
  )

  it("retains a pending task's copy when the same account reply only knows its id", async () => {
    const [first, second] = await pair()
    insertOldTask("t", "one")
    await refresh(refreshAnswer([first], { unsaved: ["token-old"] }))
    await signIn()
    await applyToPhone(
      { do: "remove", kind: "calendar", record: subscriptionOf("new") },
      {
        do: "put",
        kind: "task",
        record: "t",
        fields: { owner: { classId: "one" }, done: true },
      },
    )
    await refresh(refreshAnswer([second]))
    expect(ownerOf("t")).toMatchObject({ class: { title: "Class one" } })
    expect(loadTasks().byEvent.get("one")).toHaveLength(1)
    expect(db.select().from(checklistItems).get()?.isChecked).toBe(true)
    await applyToPhone({
      do: "put",
      kind: "task",
      record: "t",
      fields: { owner: { classId: "other" } },
    })
    expect(ownerOf("t")).toEqual({ classId: "other" })
  })

  it("keeps the target room when the account merges two imports", async () => {
    const feeds = await pair()
    await refresh(refreshAnswer(feeds))
    await signIn()
    await applyToPhone({
      do: "moveCalendar",
      from: subscriptionOf("new"),
      to: subscriptionOf("old"),
    })
    expect(classes()).toEqual({ old: ["one"] })
    expect(visibleClasses().map(({ location }) => location)).toEqual(["A1"])
  })

  it.each(["same", "different", "empty", "unsaved"] as const)(
    "waits for the other source before making a permanent legacy copy (%s)",
    async (kind) => {
      const [first, second] = await pair()
      insertOldTask("t", "one")
      hideClass("one")
      const mark = () => db.select().from(classMarks).get()!
      const partial = refreshAnswer([first], { unsaved: ["token-old"] })
      await refresh(partial)
      expect(ownerOf("t")).toBeNull()
      expect(mark().class).toBeNull()
      if (kind === "different") second.events[0]!.title = "Something else"
      if (kind === "empty") second.events = []
      await refresh(
        kind === "unsaved" ? partial : refreshAnswer([first, second]),
      )
      if (kind === "different") {
        expect(mark().class).toBeNull()
        expect(visibleClasses()).toHaveLength(2)
        expect(loadTasks().byEvent.size).toBe(0)
        await remove("old")
        expect(ownerOf("t")).toEqual({ classId: "one" })
        expect(loadTasks().byEvent.size).toBe(0)
      } else {
        expect(mark().class).not.toBeNull()
        expect(visibleClasses()).toHaveLength(0)
        expect(ownerOf("t")).toMatchObject({ class: { uid: "one" } })
        expect(loadTasks().byEvent.get("one")).toHaveLength(1)
      }
    },
  )
})

describe("a refresh that lacks a calendar", () => {
  it("1 of 1 is missing: it is marked, keeps its classes, and the refresh succeeds", async () => {
    await hold("a")
    await expect(
      refresh(refreshAnswer([], { missing: ["token-a"] })),
    ).resolves.toMatchObject(READY)
    expect(await missingIds()).toEqual(["a"])
    expect(classes()).toEqual({ a: ["a-old"] })
  })

  it("1 of 5 is missing: it keeps its classes, and the four others are updated", async () => {
    await hold("a", "b", "c", "d", "e")
    await expect(
      refresh(
        refreshAnswer(
          ["a", "b", "d", "e"].map((id) => sent(id, [`${id}-new`])),
          { missing: ["token-c"] },
        ),
      ),
    ).resolves.toMatchObject(READY)
    expect(await missingIds()).toEqual(["c"])
    expect(classes()).toEqual({
      a: ["a-new"],
      b: ["b-new"],
      c: ["c-old"],
      d: ["d-new"],
      e: ["e-new"],
    })
  })

  it("keeps the date of the first time, and clears it when the server has it again", async () => {
    await hold("a")
    await refresh(refreshAnswer([], { missing: ["token-a"] }))
    const { unavailableSince } = rowOf("a")
    await new Promise((resolve) => setTimeout(resolve, 5))
    await refresh(refreshAnswer([], { missing: ["token-a"] }))
    expect(rowOf("a").unavailableSince).toBe(unavailableSince)

    await refresh(refreshAnswer([sent("a", ["a-new"])]))
    expect(await missingIds()).toEqual([])
    expect(classes()).toEqual({ a: ["a-new"] })
  })

  it("found without its classes: they stay, nothing is marked, and the refresh succeeds", async () => {
    await hold("a", "b")
    await expect(
      refresh(refreshAnswer([sent("b", ["b-new"])], { unsaved: ["token-a"] })),
    ).resolves.toMatchObject(READY)
    expect(await missingIds()).toEqual([])
    expect(classes()).toEqual({ a: ["a-old"], b: ["b-new"] })
  })

  it("an empty timetable that came replaces the classes", async () => {
    await hold("a", "b")
    await refresh(refreshAnswer([sent("a", []), sent("b", ["b-new"])]))
    expect(classes()).toEqual({ b: ["b-new"] })
  })

  it.each([
    ["without a date", { startsAt: "nonsense" }],
    ["that end before they start", { endsAt: "2027-01-12T08:00:00.000Z" }],
    ["of a whole day that start at noon", { allDay: true }],
  ])(
    "classes %s are not an empty timetable, and one among others is left out",
    async (_, fault) => {
      await hold("a", "b")
      const allBad = sent("a", ["a-new"])
      const oneBad = sent("b", ["b-bad", "b-new"])
      Object.assign(allBad.events[0]!, fault)
      Object.assign(oneBad.events[0]!, fault)
      await refresh(refreshAnswer([allBad, oneBad]))
      expect(classes()).toEqual({ a: ["a-old"], b: ["b-new"] })
    },
  )

  it.each([
    ["a request that fails", new Error("offline")],
    ["an answer without statuses", { calendars: [] }],
    ["an answer that forgets a calendar", refreshAnswer([sent("a", [])])],
    [
      "an answer that says both of one calendar",
      refreshAnswer([sent("a", []), sent("b", [])], { missing: ["token-b"] }),
    ],
    [
      "an answer with a status this app does not know",
      {
        calendars: [sent("a", [])],
        statuses: [
          { token: "token-a", status: "found" },
          { token: "token-b", status: "paused" },
        ],
      },
    ],
    [
      "an answer with a calendar nobody asked for",
      refreshAnswer([sent("a", []), sent("b", []), sent("c", [])]),
    ],
    [
      "an answer that gives a calendar the id of another",
      refreshAnswer([
        sent("a", []),
        {
          ...sent("b", []),
          calendar: { ...sent("a", []).calendar, token: "token-b" },
        },
      ]),
    ],
    [
      "an answer that gives a calendar an id the phone does not know",
      refreshAnswer([
        sent("a", []),
        {
          ...sent("b", []),
          calendar: { ...sent("c", []).calendar, token: "token-b" },
        },
      ]),
    ],
  ])("%s marks and changes nothing", async (_, answer) => {
    await hold("a", "b")
    await expect(refresh(answer)).resolves.toEqual({
      status: "failed",
      reason: "remote-read",
    })
    expect(await missingIds()).toEqual([])
    expect(classes()).toEqual({ a: ["a-old"], b: ["b-old"] })
  })

  it("marks nothing when the classes cannot be saved", async () => {
    await hold("a", "b")
    database.onExecute = (source) => {
      if (source.startsWith('insert into "calendar_events"'))
        throw new Error("disk full")
    }
    const outcome = await refresh(
      refreshAnswer([sent("a", ["a-new"])], { missing: ["token-b"] }),
    )
    database.onExecute = undefined
    expect(outcome).toEqual({ status: "failed", reason: "event-write" })
    expect(await missingIds()).toEqual([])
    expect(classes()).toEqual({ a: ["a-old"], b: ["b-old"] })
  })

  /** "a" holds the class "shared", with a task and an exam mark. Then the server lacks "a". */
  async function holdSharedClass() {
    await upsert(calendar("a"))
    await upsert(calendar("b"))
    await refresh(
      refreshAnswer([sent("a", ["shared", "a-old"]), sent("b", [])]),
    )
    insertOldTask("task-1", "shared")
    writeStudentEdits([
      {
        do: "change",
        kind: "classMark",
        record: "mark-1",
        fields: { class: { uid: "shared" }, exam: "forced" },
        details: { classUid: "shared" },
      },
    ])
  }

  /** The server lacks "a". Now "b" has the class "shared", in this room. */
  const refreshShared = (location: string, lacks: "missing" | "unsaved") => {
    const live = sent("b", ["shared", "b-new"])
    live.events[0]!.location = location
    return refresh(refreshAnswer([live], { [lacks]: ["token-a"] }))
  }

  const roomOf = (uid: string) =>
    visibleClasses().find((event) => event.id === uid)?.location

  const both = { a: ["a-old", "shared"], b: ["b-new", "shared"] }
  it.each([
    [true, true, "New"],
    [true, false, "A1"],
    [false, true, "New"],
    [false, false, undefined],
  ] as const)(
    "stores both copies and shows a visible room (a %s, b %s)",
    async (isAShown, isBShown, room) => {
      await holdSharedClass()
      await setVisible("a", isAShown)
      await setVisible("b", isBShown)
      await expect(refreshShared("New", "missing")).resolves.toMatchObject(
        READY,
      )
      expect(classes()).toEqual(both)
      expect(roomOf("shared")).toBe(room)
    },
  )

  it.each(["missing", "unsaved"] as const)(
    "a class that a calendar shares stays with it, and nothing of it is lost (%s)",
    async (lacks) => {
      await holdSharedClass()
      for (const [isBShown, room] of [
        [false, "B1"],
        [true, "B2"],
        [false, "B3"],
      ] as const) {
        await setVisible("b", isBShown)
        await refreshShared(room, lacks)
        expect(classes()).toEqual(both)
        expect(roomOf("shared")).toBe(isBShown ? room : "A1")
      }

      // "b" no longer has the class.
      await refresh(
        refreshAnswer([sent("b", ["b-new"])], { [lacks]: ["token-a"] }),
      )
      expect(classes()).toEqual({ a: ["a-old", "shared"], b: ["b-new"] })
      expect(roomOf("shared")).toBe("A1")
      expect(ownerOf("task-1")).toMatchObject({
        class: { title: "Class shared" },
      })
      expect(db.select().from(classMarks).all()).toMatchObject([
        { key: "mark-1", exam: "forced" },
      ])
    },
  )

  it("a shared class is there once when the missing calendar is added again", async () => {
    await holdSharedClass()
    await refreshShared("B1", "missing")
    await addAgain(subscriptionOf("a"), calendar("new"))
    expect(classes()).toEqual({
      new: ["a-old", "shared"],
      b: ["b-new", "shared"],
    })
    await refresh(
      refreshAnswer([
        sent("new", ["shared", "a-new"]),
        sent("b", ["shared", "b-new"]),
      ]),
    )
    expect(classes()).toEqual({
      new: ["a-new", "shared"],
      b: ["b-new", "shared"],
    })
    expect(
      visibleClasses()
        .map(({ id }) => id)
        .sort(),
    ).toEqual(["a-new", "b-new", "shared"])
    expect(loadTasks().byEvent.get("shared")).toHaveLength(1)
  })

  it("keeps the task after the other source is removed", async () => {
    await holdSharedClass()
    await refreshShared("B1", "missing")
    expect(countTasksOnlyOn("a")).toBe(0)
    await remove("a")
    expect(roomOf("shared")).toBe("B1")
    expect(loadTasks().byEvent.get("shared")).toHaveLength(1)
    expect(classes()).toEqual({ b: ["b-new", "shared"] })
  })

  it("says which calendars came with their classes", async () => {
    await hold("a", "b", "c", "d")
    const broken = sent("b", ["b-new"])
    broken.events[0]!.startsAt = "nonsense"
    await expect(
      refresh(
        refreshAnswer([sent("a", []), broken], {
          missing: ["token-c"],
          unsaved: ["token-d"],
        }),
      ),
    ).resolves.toEqual({ ...READY, received: new Set(["a"]) })
  })

  it("ignores what the answer says of a calendar nobody asked for", async () => {
    await hold("a")
    const answer = refreshAnswer([sent("a", ["a-new"])], { missing: ["other"] })
    answer.statuses.push({ token: "another", status: "paused" })
    await expect(refresh(answer)).resolves.toMatchObject(READY)
    expect(classes()).toEqual({ a: ["a-new"] })
  })
})

describe("a missing calendar added again", () => {
  const lose = async (id: string) => {
    await hold(id)
    await refresh(refreshAnswer([], { missing: [`token-${id}`] }))
  }

  it("keeps its subscription and color, and its classes until the new ones", async () => {
    await lose("a")
    db.update(userCalendars).set({ color: "#AA0000" }).run()
    await setVisible("a", false)
    const { subscriptionId } = rowOf("a")

    await expect(
      addAgain(subscriptionId!, calendar("new", "Server name")),
    ).resolves.toBe("added")
    expect(db.select().from(userCalendars).all()).toHaveLength(1)
    expect(rowOf("new")).toMatchObject({
      subscriptionId,
      token: "token-new",
      name: "Server name",
      serverName: "Server name",
      color: "#AA0000",
      visible: true,
      unavailableSince: null,
    })
    expect(classes()).toEqual({ new: ["a-old"] })

    // Somebody else renames it later: without an account, the name follows.
    await refresh(refreshAnswer([sent("new", ["a-new"], "Newer name")]))
    expect(rowOf("new").name).toBe("Newer name")
    expect(classes()).toEqual({ new: ["a-new"] })
  })

  it("keeps the tasks, the marks and the personal data", async () => {
    await lose("a")
    insertOldTask("task-1", "a-old")
    insertPersonalEvent("dentist")
    writeStudentEdits([
      {
        do: "change",
        kind: "subject",
        record: "class a-old",
        fields: { color: "#00AA00" },
      },
      {
        do: "change",
        kind: "classMark",
        record: "mark-1",
        fields: { class: { uid: "a-old" }, hidden: true },
        details: { classUid: "a-old" },
      },
    ])
    await addAgain(subscriptionOf("a"), calendar("new"))
    // The school uses other ids now: the class is found again through its copy.
    await refresh(refreshAnswer([sent("new", ["a-new"])]))

    expect(ownerOf("task-1")).toMatchObject({
      class: { title: "Class a-old" },
    })
    expect(db.select().from(checklistItems).all()).toHaveLength(1)
    expect(db.select().from(classMarks).all()).toMatchObject([
      { key: "mark-1", hidden: true, class: expect.stringContaining("a-old") },
    ])
    expect(db.select().from(personalEvents).all()).toHaveLength(1)
  })

  it("ignores a late answer about the calendar it replaced", async () => {
    await lose("a")
    mockFetch.mockImplementationOnce(async () => {
      await addAgain(subscriptionOf("a"), calendar("new"))
      return refreshAnswer([], { missing: ["token-a"] })
    })
    const { result } = await renderHook(() => useSyncCalendars(), {
      wrapper: queries.wrapper,
    })
    await act(async () => void (await result.current.sync()))
    expect(await missingIds()).toEqual([])
    expect(classes()).toEqual({ new: ["a-old"] })
  })

  it("replaces nothing when the server has it again", async () => {
    await lose("a")
    await refresh(refreshAnswer([sent("a", ["a-new"])]))
    await expect(addAgain(subscriptionOf("a"), calendar("new"))).resolves.toBe(
      "availableAgain",
    )
    expect((await findAll()).map(({ id }) => id)).toEqual(["a"])
    expect(classes()).toEqual({ a: ["a-new"] })
  })

  it("is one calendar when an old page imports it a second time", async () => {
    await lose("a")
    const subscriptionId = subscriptionOf("a")
    await expect(isAvailableAgain(subscriptionId)).resolves.toBe(false)
    await addAgain(subscriptionId, calendar("new"))
    await expect(isAvailableAgain(subscriptionId)).resolves.toBe(true)
    await expect(addAgain(subscriptionId, calendar("newer"))).resolves.toBe(
      "availableAgain",
    )
    expect((await findAll()).map(({ id }) => id)).toEqual(["new"])
  })

  it("with an account, is one edit that waits, with the new calendar", async () => {
    await lose("a")
    await signIn()
    await addAgain(subscriptionOf("a"), calendar("new", "Name a"))
    const { queue, records } = await syncStorage.read("all")
    const record = subscriptionOf("new")
    expect(queue).toMatchObject([
      { action: "create", kind: "calendar", record, fields: ["visible"] },
    ])
    // The link is read from here when the edit is sent.
    expect(records).toMatchObject([
      { record, calendar: { id: "new", token: "token-new" } },
    ])
  })

  it("is a new calendar when the missing one was removed meanwhile", async () => {
    await lose("a")
    const { subscriptionId } = rowOf("a")
    await remove("a")
    await expect(isAvailableAgain(subscriptionId!)).resolves.toBe(false)
    await expect(addAgain(subscriptionId!, calendar("new"))).resolves.toBe(
      "added",
    )
    expect(rowOf("new").subscriptionId).not.toBe(subscriptionId)
    expect(classes()).toEqual({})
  })

  it("never takes the place of another calendar of this phone", async () => {
    await hold("a", "b")
    await refresh(
      refreshAnswer([sent("b", ["b-old"])], { missing: ["token-a"] }),
    )
    const before = rowOf("b").subscriptionId
    await addAgain(subscriptionOf("a"), calendar("b"))
    expect(rowOf("b").subscriptionId).toBe(before)
    expect(await missingIds()).toEqual(["a"])
    expect(classes()).toEqual({ a: ["a-old"], b: ["b-old"] })
  })

  it("removed: its classes go, and the other calendar stays", async () => {
    await hold("a", "b")
    await refresh(
      refreshAnswer([sent("b", ["b-new"])], { missing: ["token-a"] }),
    )
    await remove("a")
    expect((await findAll()).map(({ id }) => id)).toEqual(["b"])
    expect(classes()).toEqual({ b: ["b-new"] })
  })
})

// The account said that it has no calendar for this subscription: the phone forgets the
// link. The student can still see the classes, and add the calendar again.
describe("a calendar without a link any more", () => {
  const forgetLink = (id: string) =>
    applyToPhone({
      do: "put",
      kind: "calendar",
      record: subscriptionOf(id),
      fields: {},
      calendar: null,
    })
  const askedTokens = () =>
    mockFetch.mock.calls.map(([, { body }]) => JSON.parse(body).tokens)

  beforeEach(async () => {
    await hold("a", "b")
    await signIn()
    await forgetLink("a")
    mockFetch.mockClear()
  })

  it("is not asked for, and stays missing with its classes", async () => {
    await refresh(refreshAnswer([sent("b", ["b-new"])]))
    expect(askedTokens()).toEqual([["token-b"]])
    expect(await missingIds()).toEqual(["a"])
    expect(classes()).toEqual({ a: ["a-old"], b: ["b-new"] })
  })

  it("asks nothing at all when it is the only one", async () => {
    await remove("b")
    expect(await refresh(refreshAnswer([]))).toEqual({ status: "no-calendars" })
    expect(mockFetch).not.toHaveBeenCalled()
    expect(classes()).toEqual({ a: ["a-old"] })
  })

  describe("when the answer to an earlier refresh comes late", () => {
    const LATER = new Date(Date.now() + 60_000).toISOString()

    /** The phone holds the link "token-a" again, and "a" changes during the refresh. */
    const refreshDuring = async (
      change: () => Promise<void>,
      uids: string[],
    ): Promise<CalendarSyncOutcome> => {
      db.update(userCalendars)
        .set({ token: "token-a", unavailableSince: null })
        .where(eq(userCalendars.id, "a"))
        .run()
      mockFetch.mockImplementationOnce(async () => {
        await change()
        return refreshAnswer([
          sent("a", uids, "Name a", LATER),
          sent("b", ["b-new"], "Name b", LATER),
        ])
      })
      const { result } = await renderHook(() => useSyncCalendars(), {
        wrapper: queries.wrapper,
      })
      let outcome!: CalendarSyncOutcome
      await act(async () => {
        outcome = await result.current.sync()
      })
      expect(askedTokens()).toEqual([["token-a", "token-b"]])
      return outcome
    }

    it.each([
      ["no class", []],
      ["other classes", ["a-new"]],
      ["a class of the other calendar", ["b-new"]],
    ])("with %s, it stays missing with its old ones", async (_, uids) => {
      const outcome = await refreshDuring(() => forgetLink("a"), uids)
      expect(rowOf("a").token).toBe("")
      expect(await missingIds()).toEqual(["a"])
      expect(classes()).toEqual({ a: ["a-old"], b: ["b-new"] })
      expect(rowOf("a").lastUpdatedAt).toBe(READ_AT)
      expect(rowOf("b").lastUpdatedAt).toBe(LATER)
      expect(outcome).toEqual({ ...READY, received: new Set(["b"]) })
    })

    it("keeps its classes when its link was replaced", async () => {
      const replaceLink = async () => {
        db.update(userCalendars)
          .set({ token: "token-a-2" })
          .where(eq(userCalendars.id, "a"))
          .run()
      }
      await refreshDuring(replaceLink, [])
      expect(classes()).toEqual({ a: ["a-old"], b: ["b-new"] })
      expect(rowOf("a").lastUpdatedAt).toBe(READ_AT)
    })
  })

  it("takes a new link, and keeps its subscription and its classes", async () => {
    const subscriptionId = subscriptionOf("a")
    await expect(isAvailableAgain(subscriptionId)).resolves.toBe(false)
    await expect(addAgain(subscriptionId, calendar("new"))).resolves.toBe(
      "added",
    )
    expect(rowOf("new")).toMatchObject({
      subscriptionId,
      token: "token-new",
      unavailableSince: null,
    })
    expect(classes()).toEqual({ new: ["a-old"], b: ["b-old"] })
  })

  it("is removed with its classes", async () => {
    await remove("a")
    expect((await findAll()).map(({ id }) => id)).toEqual(["b"])
    expect(classes()).toEqual({ b: ["b-old"] })
  })
})

it("an import succeeds when the account merges the calendar during the refresh", async () => {
  await hold("a")
  await signIn()
  await upsert(calendar("imported"))
  const [from, to] = [subscriptionOf("imported"), subscriptionOf("a")]
  const later = new Date(Date.now() + 60_000).toISOString()
  mockFetch.mockImplementationOnce(async () => {
    await applyToPhone({ do: "moveCalendar", from, to })
    return refreshAnswer([
      sent("a", ["a-new"], "Name a", later),
      sent("imported", ["imported-new"], "Name imported", later),
    ])
  })
  const { result } = await renderHook(
    () => useCalendarImportResult("imported"),
    { wrapper: queries.wrapper },
  )
  await waitFor(() => expect(result.current.phase).not.toBe("loading"))
  expect(result.current.phase).toBe("success")
  expect((await findAll()).map(({ id }) => id)).toEqual(["a"])
  expect(classes()).toEqual({ a: ["a-new"] })
  expect(rowOf("a").lastUpdatedAt).toBe(later)
})

it("only finishes the first download for usable responses, including an empty one", async () => {
  for (const id of ["a", "b", "c"]) await upsert(calendar(id))
  db.update(userCalendars).set({ awaitingClasses: true }).run()
  const pending = async () =>
    (await findAll())
      .filter((c) => c.awaitingClasses)
      .map((c) => c.id)
      .sort()
  await refresh(new Error("offline"))
  expect(await pending()).toEqual(["a", "b", "c"])
  await refresh(
    refreshAnswer([sent("a", ["new"]), sent("b", [" "])], {
      missing: ["token-c"],
    }),
  )
  expect(classes()).toEqual({ a: ["new"] })
  expect(await pending()).toEqual(["b", "c"])
  expect(await missingIds()).toEqual(["c"])
  await refresh(
    refreshAnswer([sent("b", [])], {
      unsaved: ["token-c"],
      missing: ["token-a"],
    }),
  )
  expect(await pending()).toEqual(["c"])
  expect(classes()).toEqual({ a: ["new"] })
  await refresh(
    refreshAnswer([sent("c", [])], {
      unsaved: ["token-a", "token-b"],
      problems: {
        "token-c": { state: "link_dead", since: READ_AT, needsNewLink: true },
      },
    }),
  )
  expect(await pending()).toEqual(["c"])
  await refresh(
    refreshAnswer([sent("c", ["back"])], { unsaved: ["token-a", "token-b"] }),
  )
  expect(await pending()).toEqual([])
  expect(classes()).toEqual({ a: ["new"], c: ["back"] })
})

describe("a calendar that the server can no longer refresh", () => {
  const dead = {
    state: "link_dead",
    since: "2026-12-10T07:00:00.000Z",
    isEmpty: false,
    needsNewLink: true,
  }
  const silent = { ...dead, state: "school_silent", needsNewLink: false }

  /** The server still gives the last classes it read. */
  const refreshWith = (problem: unknown) =>
    refresh(
      refreshAnswer([sent("a", ["a-old"])], {
        problems: { "token-a": problem },
      }),
    )

  const problems = async () => {
    const { result, unmount } = await renderHook(() => useRefreshProblems())
    const found = Object.fromEntries(result.current)
    await unmount()
    return found
  }

  beforeEach(async () => {
    await hold("a")
  })

  it("is known by its reason until it works again", async () => {
    await expect(refreshWith(dead)).resolves.toMatchObject(READY)
    expect(await problems()).toEqual({ a: { ...dead, isRead: false } })
    expect(classes()).toEqual({ a: ["a-old"] })

    await refresh(refreshAnswer([sent("a", ["a-new"])]))
    expect(await problems()).toEqual({})
  })

  it("keeps what is known when a refresh fails", async () => {
    await refreshWith(dead)
    await refresh(new Error("offline"))
    expect(await problems()).toEqual({ a: { ...dead, isRead: false } })
  })

  it("has a date that a screen can show, whatever the offset", async () => {
    await refreshWith({ ...dead, since: "2026-12-10T07:00:00.000+25:00" })
    expect((await problems()).a?.since).toBe("2026-12-09T06:00:00.000Z")
  })

  it("stays read, until the student has something else to do", async () => {
    await refreshWith(silent)
    markRefreshProblemsRead(["a"])
    await refreshWith({ ...silent, since: "2026-12-11T07:00:00.000Z" })
    expect(await problems()).toMatchObject({ a: { isRead: true } })
    await refreshWith({ ...silent, needsNewLink: true })
    expect(await problems()).toMatchObject({ a: { isRead: false } })
    markRefreshProblemsRead(["a"])
    await refreshWith(dead)
    expect(await problems()).toMatchObject({ a: { isRead: false } })
  })

  it.each([
    ["a reason of a later version", { ...dead, state: "paused" }],
    ["a date that is none", { ...dead, since: "soon" }],
    [
      "a day that does not exist",
      { ...dead, since: "2026-02-30T00:00:00.000Z" },
    ],
    ["a text", "link_dead"],
    ["null", null],
  ])("says nothing of %s, and gets its classes", async (_, problem) => {
    await expect(refreshWith(problem)).resolves.toMatchObject(READY)
    expect(await problems()).toEqual({})
  })

  /** The new link of the school: the same class under another id. */
  const newLink = () => {
    const answer = sent("new", ["a-new"], "Name of the new link")
    const events = answer.events.map((event) => ({
      ...event,
      title: "Class a-old",
    }))
    return refreshAnswer([{ ...answer, events }])
  }

  it("takes a new link, and keeps all that the student made", async () => {
    db.update(userCalendars).set({ color: "#AA0000" }).run()
    writeStudentEdits([
      {
        do: "change",
        kind: "calendar",
        record: subscriptionOf("a"),
        fields: { name: "My calendar" },
      },
    ])
    addTask("a-old", "Read chapter 3")
    insertPersonalEvent("dentist")
    startClassMarks()
    hideClass("a-old")
    expect(marksOfToday().uidHiddenEvents).toEqual(["a-old"])
    await refreshWith(dead)
    const subscriptionId = subscriptionOf("a")
    await expect(isAvailableAgain(subscriptionId)).resolves.toBe(false)
    await expect(
      addAgain(subscriptionId, calendar("new", "Name of the new link")),
    ).resolves.toBe("added")

    expect((await findAll()).map(({ id }) => id)).toEqual(["new"])
    expect(classes()).toEqual({ new: ["a-old"] })
    expect(await problems()).toEqual({})
    await refresh(newLink())
    expect(rowOf("new")).toMatchObject({
      subscriptionId,
      color: "#AA0000",
      name: "My calendar",
    })
    expect(classes()).toEqual({ new: ["a-new"] })
    expect(marksOfToday().uidHiddenEvents).toEqual(["a-new"])
    expect(
      loadTasks()
        .byEvent.get("a-new")
        ?.map(({ item }) => item.content),
    ).toEqual(["Read chapter 3"])
    expect(db.select().from(personalEvents).all()).toHaveLength(1)
  })

  it("keeps what is on its classes when another calendar has the same ones", async () => {
    const twin = (id: string, uid: string) => {
      const answer = sent(id, [uid])
      return {
        ...answer,
        events: answer.events.map((event) => ({ ...event, title: "Maths" })),
      }
    }
    await upsert(calendar("other"))
    await refresh(refreshAnswer([twin("a", "a-old"), twin("other", "other-1")]))
    addTask("a-old", "Read chapter 3")
    startClassMarks()
    hideClass("a-old")
    expect(marksOfToday().uidHiddenEvents).toEqual(["a-old"])

    const contentOn = (uid: string) =>
      loadTasks()
        .byEvent.get(uid)
        ?.map(({ item }) => item.content)
    // A second new link too: the copies still name the first calendar.
    for (const id of ["new", "newer"]) {
      const before = id === "new" ? "a" : "new"
      db.update(userCalendars)
        .set({ unavailableSince: READ_AT })
        .where(eq(userCalendars.id, before))
        .run()
      await addAgain(subscriptionOf(before), calendar(id))
      await refresh(
        refreshAnswer([twin(id, `${id}-1`), twin("other", "other-1")]),
      )
      expect(marksOfToday().uidHiddenEvents).toEqual([`${id}-1`])
      expect(contentOn(`${id}-1`)).toEqual(["Read chapter 3"])
      expect(contentOn("other-1")).toBeUndefined()
    }
  })

  it("replaces nothing when its link works again meanwhile", async () => {
    await refreshWith(dead)
    await refresh(refreshAnswer([sent("a", ["a-new"])]))
    await expect(addAgain(subscriptionOf("a"), calendar("new"))).resolves.toBe(
      "availableAgain",
    )
    expect(classes()).toEqual({ a: ["a-new"] })
  })

  it("takes the new link when a refresh meanwhile says nothing of the dead one", async () => {
    await refreshWith(dead)
    const old = sent("a", ["a-old"], "Name a", dead.since)
    await refresh(refreshAnswer([old]))
    expect(await problems()).toEqual({})
    const subscriptionId = subscriptionOf("a")
    await expect(isAvailableAgain(subscriptionId)).resolves.toBe(false)
    await expect(addAgain(subscriptionId, calendar("new"))).resolves.toBe(
      "added",
    )
    expect((await findAll()).map(({ id }) => id)).toEqual(["new"])
  })
})

describe("the name of a calendar", () => {
  const nameOnPhone = "My name"
  const rename = () => {
    const { subscriptionId } = rowOf("a")
    writeStudentEdits([
      {
        do: "change",
        kind: "calendar",
        record: subscriptionId!,
        fields: { name: nameOnPhone },
      },
    ])
  }

  it.each(["on", "kept"] as const)(
    "belongs to the student with an account (%s): a refresh and adding it again leave it",
    async (status) => {
      await hold("a")
      joinAccount(status)
      rename()
      await refresh(refreshAnswer([sent("a", [], "Server name")]))
      expect(rowOf("a")).toMatchObject({
        name: nameOnPhone,
        serverName: "Server name",
      })

      await setVisible("a", false)
      await upsert(calendar("a", "Newer server name"))
      expect(rowOf("a")).toMatchObject({
        name: nameOnPhone,
        serverName: "Newer server name",
        visible: true,
      })
    },
  )

  it.each(["on", "kept"] as const)(
    "stays on the phone when the calendar is added again, with an account (%s)",
    async (status) => {
      await hold("a")
      joinAccount(status)
      rename()
      await refresh(refreshAnswer([sent("a", [], "Server name")]))
      await expect(nameToShare(subscriptionOf("a"))).resolves.toBe(
        "Server name",
      )
    },
  )

  it("is not sent when the name of the server is not known", async () => {
    await hold("a")
    joinAccount()
    rename()
    db.update(userCalendars).set({ serverName: null }).run()
    await expect(nameToShare(subscriptionOf("a"))).resolves.toBe("")
  })

  it("is sent without an account, where everyone has the same", async () => {
    await hold("a")
    await updateName("a", "Renamed for everyone")
    await expect(nameToShare(subscriptionOf("a"))).resolves.toBe(
      "Renamed for everyone",
    )
    // A calendar of a version that did not keep the name of the server.
    db.update(userCalendars).set({ serverName: null }).run()
    await expect(nameToShare(subscriptionOf("a"))).resolves.toBe(
      "Renamed for everyone",
    )
  })

  it("is not that of a refresh from before the calendar was added anew", async () => {
    await hold("a")
    mockFetch.mockImplementationOnce(async () => {
      await remove("a")
      await upsert(calendar("a", "New name"))
      return refreshAnswer([sent("a", [], "Older name")])
    })
    const { result } = await renderHook(() => useSyncCalendars(), {
      wrapper: queries.wrapper,
    })
    await act(async () => void (await result.current.sync()))
    expect(rowOf("a").name).toBe("New name")
  })

  it.each([
    ["with an account", true],
    ["without one", false],
  ])("is written once, not at each refresh, %s", async (_, inAccount) => {
    await hold("a")
    if (inAccount) {
      joinAccount()
      rename()
    }
    await refresh(refreshAnswer([sent("a", [], "Server name")]))
    const writes: string[] = []
    database.onExecute = (source) => void writes.push(source)
    await refresh(refreshAnswer([sent("a", [], "Server name")]))
    database.onExecute = undefined
    expect(
      writes.filter((source) => source.startsWith('update "user_calendars"')),
    ).toEqual([])
  })

  it("follows the server again after an older version wrote the name alone", async () => {
    await hold("a")
    db.update(userCalendars).set({ name: "Refreshed there" }).run()
    await refresh(refreshAnswer([sent("a", [], "Refreshed there")]))
    await refresh(refreshAnswer([sent("a", [], "Later name")]))
    expect(rowOf("a")).toMatchObject({
      name: "Later name",
      serverName: "Later name",
    })
  })

  it("is the shared one without an account, as before", async () => {
    await hold("a")
    await updateName("a", "Renamed for everyone")
    await refresh(refreshAnswer([sent("a", [], "Server name")]))
    expect(rowOf("a").name).toBe("Server name")
    await upsert(calendar("a", "Newer server name"))
    expect(rowOf("a").name).toBe("Newer server name")
  })
})
