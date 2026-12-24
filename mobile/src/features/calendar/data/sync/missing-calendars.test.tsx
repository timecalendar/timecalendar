/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"

import { customFetch } from "@/api/mutator"
import {
  calendarEvents,
  checklistItems,
  classMarks,
  db,
  eq,
  personalEvents,
  syncState,
  userCalendars,
  writeStudentEdits,
} from "@/db"
import {
  addAgain,
  findAll,
  remove,
  setVisible,
  upsert,
  type UserCalendar,
} from "@/features/calendar-sources/data/user-calendars"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { createTestQueryClient } from "@/test-support/query-client"
import { refreshAnswer } from "@/test-support/refresh-answer"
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

const calendar = (id: string, name = `Name ${id}`): UserCalendar => ({
  id,
  token: `token-${id}`,
  name,
  schoolName: "School",
  schoolId: undefined,
  lastUpdatedAt: new Date("2026-12-01T08:00:00.000Z"),
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
  visible: true,
})

/** The calendar as the server sends it, with these classes. */
const sent = (id: string, uids: string[], name = `Name ${id}`) => ({
  calendar: { id, token: `token-${id}`, name },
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

describe("a refresh that lacks a calendar", () => {
  it("1 of 1 is missing: it is marked, keeps its classes, and the refresh succeeds", async () => {
    await hold("a")
    await expect(
      refresh(refreshAnswer([], { missing: ["token-a"] })),
    ).resolves.toEqual(READY)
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
    ).resolves.toEqual(READY)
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
    ).resolves.toEqual(READY)
    expect(await missingIds()).toEqual([])
    expect(classes()).toEqual({ a: ["a-old"], b: ["b-new"] })
  })

  it("an empty timetable that came replaces the classes", async () => {
    await hold("a", "b")
    await refresh(refreshAnswer([sent("a", []), sent("b", ["b-new"])]))
    expect(classes()).toEqual({ b: ["b-new"] })
  })

  it("classes that cannot be read are not an empty timetable", async () => {
    await hold("a", "b")
    const broken = sent("a", ["a-new"])
    broken.events[0]!.startsAt = "nonsense"
    await refresh(refreshAnswer([broken, sent("b", ["b-new"])]))
    expect(classes()).toEqual({ a: ["a-old"], b: ["b-new"] })
  })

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

  it("a class shared with a calendar that came is stored once, as it came", async () => {
    await upsert(calendar("a"))
    await upsert(calendar("b"))
    await refresh(
      refreshAnswer([sent("a", ["holiday", "a-old"]), sent("b", [])]),
    )
    await expect(
      refresh(
        refreshAnswer([sent("b", ["holiday"])], { missing: ["token-a"] }),
      ),
    ).resolves.toEqual(READY)
    expect(classes()).toEqual({ a: ["a-old"], b: ["holiday"] })
  })
})

describe("a missing calendar added again", () => {
  const lose = async (id: string) => {
    await hold(id)
    await refresh(refreshAnswer([], { missing: [`token-${id}`] }))
  }

  it("keeps its subscription, name and color, and its classes until the new ones", async () => {
    await lose("a")
    db.update(userCalendars).set({ color: "#AA0000" }).run()
    await setVisible("a", false)
    const { subscriptionId } = rowOf("a")

    await expect(addAgain("a", calendar("new", "Server name"))).resolves.toBe(
      "added",
    )
    expect(db.select().from(userCalendars).all()).toHaveLength(1)
    expect(rowOf("new")).toMatchObject({
      subscriptionId,
      token: "token-new",
      name: "Name a",
      color: "#AA0000",
      visible: true,
      unavailableSince: null,
    })
    expect(classes()).toEqual({ new: ["a-old"] })

    // The journey gave the name of the student to the server.
    await refresh(refreshAnswer([sent("new", ["a-new"], "Name a")]))
    expect(rowOf("new").name).toBe("Name a")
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
    await addAgain("a", calendar("new"))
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
      await addAgain("a", calendar("new"))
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
    await expect(addAgain("a", calendar("new"))).resolves.toBe("availableAgain")
    expect((await findAll()).map(({ id }) => id)).toEqual(["a"])
    expect(classes()).toEqual({ a: ["a-new"] })
  })

  it("is a new calendar when the missing one was removed meanwhile", async () => {
    await lose("a")
    const { subscriptionId } = rowOf("a")
    await remove("a")
    await expect(addAgain("a", calendar("new"))).resolves.toBe("added")
    expect(rowOf("new").subscriptionId).not.toBe(subscriptionId)
    expect(classes()).toEqual({})
  })

  it("never takes the place of another calendar of this phone", async () => {
    await hold("a", "b")
    await refresh(
      refreshAnswer([sent("b", ["b-old"])], { missing: ["token-a"] }),
    )
    const before = rowOf("b").subscriptionId
    await addAgain("a", calendar("b"))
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

  it("is written once with an account, not at each refresh", async () => {
    await hold("a")
    joinAccount()
    rename()
    await refresh(refreshAnswer([sent("a", [], "Server name")]))
    const writes: string[] = []
    database.onExecute = (source) => void writes.push(source)
    await refresh(refreshAnswer([sent("a", [], "Server name")]))
    database.onExecute = undefined
    expect(
      writes.filter((source) => source.startsWith('update "user_calendars"')),
    ).toEqual([])
  })

  it("is the shared one without an account, as before", async () => {
    await hold("a")
    rename()
    await refresh(refreshAnswer([sent("a", [], "Server name")]))
    expect(rowOf("a").name).toBe("Server name")
    await upsert(calendar("a", "Newer server name"))
    expect(rowOf("a").name).toBe("Newer server name")
  })
})
