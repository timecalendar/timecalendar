/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"
import type { Fields } from "@timecalendar/client-core/sync"

import {
  calendarEvents,
  db,
  personalEvents,
  syncUnknown,
  writeStudentEdits,
} from "@/db"
import {
  type CalendarEvent,
  eventKey,
  toDateShown,
  toExamTarget,
  useEventDetails,
} from "@/features/calendar/data"
import { setClassExam, undoMarks } from "@/features/class-marks/data"
import {
  addTask,
  attachTask,
  type ChecklistActions,
  readTasks,
  removeTask,
  saveTaskOwnersAtStart,
  setTaskDone,
  setTaskText,
  undoTaskEdit,
  useChecklist,
  useChecklistActions,
  useChecklistProgress,
} from "@/features/event-checklists/data"
import { useTasksHub } from "@/features/tasks-hub/data"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  deletion,
  editDates,
  linesShown,
  moveBy,
  ZONE,
} from "@/test-support/series-requests"
import { applyToPhone, readQueue, signIn } from "@/test-support/sync-memory"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  readTaskRows,
  saveEvents,
  screensToFollow,
} from "@/test-support/task-database"
import {
  BASKET,
  dateKey,
  DENTIST,
  otherRule,
} from "@/test-support/weekly-series"

// A task or an exam mark on one practice of a series, from the hooks of the screens to the
// database and back: that practice has it, and no other.

const mockZone = "Europe/Paris"
const mockNow = new Date("2026-10-12T08:00:00.000Z")
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => mockZone,
}))
jest.mock("@/features/calendar/data/clock", () => ({
  useCalendarClock: () => mockNow,
}))
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const SHOWN = [
  "10-15 Basketball",
  "10-22 Basketball",
  "10-27 Dentist",
  "10-29 Basketball",
  "11-05 Basketball",
]
/** The dates, with these tasks. */
const withTasks = (tasks: Record<string, string>) =>
  SHOWN.map((line) => {
    const text = tasks[line.slice(0, 5)]
    return text ? `${line} ${text}` : line
  })

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  const repeat = otherRule({ until: "2026-11-05" })
  saveEvents({ rows: [{ ...BASKET, repeat }, DENTIST], marks: [] })
})

const events = () => db.select().from(personalEvents).all()

async function openDetails(day: string, uid = BASKET.uid) {
  const { result } = await renderHook(() => {
    const { event } = useEventDetails(uid, day)
    const tasks = useChecklist(event?.id ?? uid, event?.day)
    const target = (event && toDateShown(event, ZONE)) ?? uid
    return {
      event,
      tasks,
      actions: useChecklistActions(target, tasks),
      // What Home, the calendar and the widget count.
      counted: [
        ...useChecklistProgress(
          event ? [eventKey({ uid: event.id, day: event.day })] : [],
        ).entries(),
      ],
    }
  })
  return {
    event: () => result.current.event!,
    texts: () => result.current.tasks.map(({ content }) => content),
    actions: () => result.current.actions,
    counted: () => result.current.counted,
  }
}

async function openHub() {
  const { result } = await renderHook(() => useTasksHub())
  const dayOf = ({ startsAt }: { startsAt: Date }) =>
    startsAt.toISOString().slice(5, 10)
  return {
    tasks: () =>
      result.current.groups.open.flatMap(({ tasks }) =>
        tasks.map(({ item, owner }) => `${dayOf(owner)} ${item.content}`),
      ),
    withoutClass: () =>
      result.current.groups.withoutClass.map(({ item }) => item.uuid),
    exams: () => result.current.exams.map(({ event }) => dayOf(event)),
    dismissed: () =>
      (result.current.dismissedExams ?? []).map(({ event }) => dayOf(event)),
    /** The date as the class picker and the exam strip give it. */
    on: (day: string) =>
      result.current.pickerEvents.find((event) => dayOf(event) === day)!,
  }
}

const inScreens = (edit: () => unknown) =>
  act(async () => {
    await edit()
    await screensToFollow()
  })

const noLonger = /no longer shows this date/u

/** What the sheet of a task gives for the date that is picked. */
function toTaskTarget(event: CalendarEvent, zone: string) {
  const date = toDateShown(event, zone)
  if (!date) throw new Error("This is a class")
  return date
}

/** One date as a screen that is open shows it. */
const dateOn = async (day: string) =>
  toTaskTarget((await openHub()).on(day), ZONE)

describe("a task", () => {
  it("added in the details of 22 October is on that date only, everywhere", async () => {
    const details = await openDetails("2026-10-22")
    const before = await openDetails("2026-10-15")
    const hub = await openHub()
    let uuid: string | undefined
    await inScreens(async () => {
      uuid = await details.actions().add()
    })
    await inScreens(() => details.actions().setContent(uuid!, "Shoes"))

    expect(details.texts()).toEqual(["Shoes"])
    expect(before.texts()).toEqual([])
    expect(hub.tasks()).toEqual(["10-22 Shoes"])
    expect(details.counted()).toEqual([
      [
        dateKey(details.event().id, "2026-10-22"),
        expect.objectContaining({ total: 1 }),
      ],
    ])
    expect(linesShown()).toEqual(withTasks({ "10-22": "Shoes" }))
    // Nothing else of the page changed: it repeats, and nobody changed this date.
    expect(details.event()).toMatchObject({
      title: "Basketball",
      day: "2026-10-22",
      series: { isOwn: true, isChanged: false, family: BASKET.uid },
    })

    // A second one goes with the first.
    await inScreens(() => details.actions().add())
    expect(details.texts()).toEqual(["Shoes", ""])
    expect(events()).toHaveLength(3)
  })

  it("added from the class picker of the quick add is on the picked date", async () => {
    const hub = await openHub()
    await inScreens(() =>
      addTask(toTaskTarget(hub.on("10-29"), ZONE), "Bottle"),
    )
    expect(hub.tasks()).toEqual(["10-29 Bottle"])
    expect(linesShown()).toEqual(withTasks({ "10-29": "Bottle" }))
  })

  it("added on the first date goes after those that the event had before it repeated", async () => {
    insertOldTask("old", BASKET.uid, 1, "Ball")
    saveTaskOwnersAtStart()
    expect(linesShown()).toEqual(withTasks({ "10-15": "Ball" }))
    addTask(await dateOn("10-15"), "Shoes")
    expect(linesShown()).toEqual(withTasks({ "10-15": "Ball Shoes" }))
  })

  it("without a class goes to one date, and back", async () => {
    insertOldTask("lost", "gone", 1, "Bottle")
    saveTaskOwnersAtStart()
    const hub = await openHub()
    expect(hub.withoutClass()).toEqual(["lost"])

    const undo = attachTask("lost", await dateOn("10-22"), "Water")
    await inScreens(() => undefined)
    expect(hub.withoutClass()).toEqual([])
    expect(linesShown()).toEqual(withTasks({ "10-22": "Water" }))

    await inScreens(() => undoTaskEdit(undo, ZONE))
    expect(hub.withoutClass()).toEqual(["lost"])
    expect(readTaskRows().get("lost")).toMatchObject({
      eventUid: "gone",
      content: "Bottle",
      owner: null,
    })
    expect(linesShown()).toEqual(SHOWN)
    // The date stays an event of its own: nothing of it shows.
    expect(events()).toHaveLength(3)
  })

  it("removed since goes nowhere, and says it", async () => {
    const date = await dateOn("10-22")
    const before = dump(database)
    expect(() => attachTask("no such task", date, "Shoes")).toThrow(noLonger)
    expect(() => setTaskText("no such task", "Shoes")).toThrow(noLonger)
    expect(dump(database)).toEqual(before)
  })

  it("never goes to a class that took the id of its event", async () => {
    const card = await dateOn("10-27")
    editDates("10-27", deletion, "this")
    insertCalendars("cal-1")
    db.insert(calendarEvents)
      .values(classRow({ uid: DENTIST.uid }))
      .run()
    const before = dump(database)
    expect(() => addTask(card, "Card")).toThrow(noLonger)
    expect(dump(database)).toEqual(before)
  })

  it("moves from one date to another", async () => {
    const uuid = addTask(await dateOn("10-22"), "Shoes")
    const undo = attachTask(uuid, await dateOn("10-29"))
    expect(linesShown()).toEqual(withTasks({ "10-29": "Shoes" }))
    undoTaskEdit(undo, ZONE)
    expect(linesShown()).toEqual(withTasks({ "10-22": "Shoes" }))
  })
})

describe("a new text of a task that another device removed", () => {
  /** The task is gone, and the screen does not know it yet. */
  const removeElsewhere = (...uuids: string[]) =>
    applyToPhone(
      ...uuids.map((record) => ({
        do: "remove" as const,
        kind: "task" as const,
        record,
      })),
    )

  it("makes it again on its event, once, where it was", async () => {
    const card = await dateOn("10-27")
    const [first, second] = ["Card", "Keys", "Money"].map((text) =>
      addTask(card, text),
    )
    setTaskDone(second!, true)
    const details = await openDetails("2026-10-27", DENTIST.uid)
    expect(details.texts()).toEqual(["Card", "Keys", "Money"])
    await act(async () => {
      const actions = details.actions()
      await removeElsewhere(second!)
      // Two letters, before the screen reads the tasks again.
      actions.setContent(second!, "Keys o")
      actions.setContent(second!, "Keys of")
      await screensToFollow()
    })
    expect(details.texts()).toEqual(["Card", "Keys of", "Money"])
    expect(details.actions().failed).toBe(false)
    const made = readTasks().tasks.find(({ item }) => item.order === 2)!.item
    expect(made.uuid).not.toBe(second)
    expect(made.isChecked).toBe(true)
    expect(readTaskRows().has(first!)).toBe(true)
  })

  it("makes it again on the event of one date of a series", async () => {
    const uuid = addTask(await dateOn("10-22"), "Shoes")
    const details = await openDetails("2026-10-22")
    await act(async () => {
      const actions = details.actions()
      await removeElsewhere(uuid)
      actions.setContent(uuid, "Shoe")
      await screensToFollow()
    })
    expect(linesShown()).toEqual(withTasks({ "10-22": "Shoe" }))
  })

  it.each<
    [string, (actions: ChecklistActions, uuid: string) => void, unknown[]]
  >([
    ["removed", (actions, uuid) => actions.remove(uuid), []],
    [
      "ticked",
      (actions, uuid) => actions.setChecked(uuid, true),
      [{ content: "Shoe", isChecked: true }],
    ],
  ])(
    "is %s with it, before the screen reads the tasks again",
    async (_, press, left) => {
      const uuid = addTask(await dateOn("10-22"), "Shoes")
      const details = await openDetails("2026-10-22")
      await act(async () => {
        const actions = details.actions()
        await removeElsewhere(uuid)
        actions.setContent(uuid, "Shoe")
        press(actions, uuid)
        await screensToFollow()
      })
      expect(readTasks().tasks.map(({ item }) => item)).toMatchObject(left)
      expect(readTasks().tasks).toHaveLength(left.length)
      expect(details.actions().failed).toBe(false)
    },
  )

  it("keeps its place in an order that the student gives at once", async () => {
    const card = await dateOn("10-27")
    const [first, second] = ["Card", "Keys"].map((text) => addTask(card, text))
    const third = addTask(card, "Money")
    const details = await openDetails("2026-10-27", DENTIST.uid)
    await act(async () => {
      const actions = details.actions()
      await removeElsewhere(second!)
      actions.setContent(second!, "Keys of")
      await actions.reorder([second!, third, first!])
      await screensToFollow()
    })
    expect(details.texts()).toEqual(["Keys of", "Money", "Card"])
  })

  it.each<[string, () => unknown]>([
    ["is gone too", () => editDates("10-27", deletion, "this")],
    [
      "repeats now",
      () =>
        applyToPhone({
          do: "put",
          kind: "personalEvent",
          record: DENTIST.uid,
          fields: { repeat: JSON.parse(otherRule({ from: "2026-10-27" })) },
        }),
    ],
  ])("stays in its field when its event %s", async (_, writeElsewhere) => {
    await signIn()
    const uuid = addTask(await dateOn("10-27"), "Card")
    const details = await openDetails("2026-10-27", DENTIST.uid)
    let before = {}
    await act(async () => {
      const actions = details.actions()
      await removeElsewhere(uuid)
      await writeElsewhere()
      before = dump(database)
      actions.setContent(uuid, "Card and keys")
      await screensToFollow()
    })
    expect(dump(database)).toEqual(before)
    expect(details.actions().failed).toBe(true)
    expect(details.actions().unsaved).toMatchObject([
      { uuid, content: "Card and keys" },
    ])
    // The student can leave it there, or remove it.
    await inScreens(() => details.actions().remove(uuid))
    expect(details.actions().unsaved).toEqual([])
  })

  it("does not come back after the student removed it here", async () => {
    const uuid = addTask(await dateOn("10-27"), "Card")
    const details = await openDetails("2026-10-27", DENTIST.uid)
    await inScreens(() => {
      const actions = details.actions()
      actions.remove(uuid)
      actions.setContent(uuid, "Cards")
    })
    expect(details.texts()).toEqual([])
    expect(readTaskRows().size).toBe(0)
  })
})

describe("the undo of a removed task", () => {
  it("puts it back on its date, once", async () => {
    const uuid = addTask(await dateOn("10-22"), "Shoes")
    const undo = removeTask(uuid)
    expect(linesShown()).toEqual(SHOWN)
    undoTaskEdit(undo, ZONE)
    expect(linesShown()).toEqual(withTasks({ "10-22": "Shoes" }))
    const before = dump(database)
    undoTaskEdit(undo, ZONE)
    expect(dump(database)).toEqual(before)
  })

  it("is refused when the event of its date is gone since", async () => {
    const uuid = addTask(await dateOn("10-22"), "Shoes")
    const undo = removeTask(uuid)
    editDates("10-22", deletion, "this")
    const before = dump(database)
    expect(() => undoTaskEdit(undo, ZONE)).toThrow(noLonger)
    expect(dump(database)).toEqual(before)
  })

  it("is refused when its event that shows once is gone since", async () => {
    const undo = removeTask(addTask(await dateOn("10-27"), "Card"))
    editDates("10-27", deletion, "this")
    expect(() => undoTaskEdit(undo, ZONE)).toThrow(noLonger)
    expect(readTasks().tasks).toEqual([])
  })

  it("is refused when its event is gone, also for an owner that waited to be read", async () => {
    // An older version of the app kept the owner aside, without reading it.
    insertOldTask("card", "nowhere", 1, "Card")
    db.insert(syncUnknown)
      .values({
        kind: "task",
        record: "card",
        fields: JSON.stringify({ owner: { personalEvent: DENTIST.uid } }),
        whole: false,
      })
      .run()
    const undo = removeTask("card")
    editDates("10-27", deletion, "this")
    const before = dump(database)
    expect(() => undoTaskEdit(undo, ZONE)).toThrow(noLonger)
    expect(dump(database)).toEqual(before)
  })

  it("is refused when the date that had it shows no more, even if the event is there", async () => {
    const undo = removeTask(addTask(await dateOn("10-27"), "Card"))
    const weekly = (from: string) =>
      applyToPhone({
        do: "put",
        kind: "personalEvent",
        record: DENTIST.uid,
        fields: { repeat: JSON.parse(otherRule({ from })) },
      })
    await weekly("2026-10-27")
    await applyToPhone({
      do: "put",
      kind: "dateMark",
      record: "dentist 27",
      fields: {
        date: { event: DENTIST.uid, day: "2026-10-27" },
        hidden: true,
      },
    })
    const before = dump(database)
    expect(() => undoTaskEdit(undo, ZONE)).toThrow(noLonger)
    expect(dump(database)).toEqual(before)
  })

  it("puts it back when its event repeats from that date, or moved", async () => {
    const undo = removeTask(addTask(await dateOn("10-27"), "Card"))
    editDates("10-27", moveBy(1), "this")
    undoTaskEdit(undo, ZONE)
    expect(linesShown()).toContain("10-28 Dentist Card")

    const again = removeTask([...readTaskRows().keys()][0]!)
    await applyToPhone({
      do: "put",
      kind: "personalEvent",
      record: DENTIST.uid,
      fields: {
        repeat: JSON.parse(
          otherRule({ from: "2026-10-28", until: "2026-11-04" }),
        ),
      },
    })
    undoTaskEdit(again, ZONE)
    expect(linesShown()).toContain("10-28 Dentist Card")
  })

  // It can be the date that was open, or another one that was moved there.
  describe("on the first date of a series that repeats no more", () => {
    const removeAndStop = (startsAt: string) => {
      saveEvents({ rows: [BASKET], marks: [] })
      // The event had it before it repeated.
      insertOldTask("ball", BASKET.uid, 1, "Ball")
      const undo = removeTask("ball")
      saveEvents({
        rows: [{ ...BASKET, repeat: null, startsAt, endsAt: BASKET.endsAt }],
        marks: [],
      })
      return undo
    }

    it.each([
      ["the same hour", BASKET.startsAt],
      ["another hour", "2026-10-15T17:00:00.000Z"],
      ["another day", "2026-10-14T16:30:00.000Z"],
    ])("is refused at %s", (_, startsAt) => {
      const undo = removeAndStop(startsAt)
      const before = dump(database)
      expect(() => undoTaskEdit(undo, ZONE)).toThrow(noLonger)
      expect(dump(database)).toEqual(before)
    })
  })

  it("puts back one whose class was already gone", async () => {
    insertOldTask("lost", "gone", 1, "Bottle")
    saveTaskOwnersAtStart()
    // As an account can hold it: the event was deleted on a device that was away.
    await applyToPhone({
      do: "put",
      kind: "task",
      record: "alone",
      fields: { owner: { personalEvent: "gone too" }, text: "Whistle" },
    })
    const hub = await openHub()
    expect(hub.withoutClass().toSorted()).toEqual(["alone", "lost"])
    const undos = ["alone", "lost"].map(removeTask)
    await inScreens(() => undefined)
    expect(hub.withoutClass()).toEqual([])
    await inScreens(() => undos.forEach((undo) => undoTaskEdit(undo, ZONE)))
    expect(hub.withoutClass().toSorted()).toEqual(["alone", "lost"])
  })
})

describe("an exam mark", () => {
  const markOn = async (day: string, exam: "forced" | "dismissed" | null) => {
    const hub = await openHub()
    return setClassExam(toExamTarget(hub.on(day), ZONE), exam)
  }

  it("set in the details is on that date only, and leaves with its undo", async () => {
    const details = await openDetails("2026-10-22")
    const hub = await openHub()
    expect(hub.exams()).toEqual([])
    const undo = setClassExam(toExamTarget(details.event(), ZONE), "forced")
    await inScreens(() => undefined)
    expect(hub.exams()).toEqual(["10-22"])

    await inScreens(() => undoMarks(undo))
    expect(hub.exams()).toEqual([])
    expect(linesShown()).toEqual(SHOWN)
    expect(events()).toHaveLength(3)
  })

  it("taken off one date leaves the others of a series that is an exam", async () => {
    const [series] = events()
    db.delete(personalEvents).run()
    db.insert(personalEvents)
      .values({ ...series!, exam: "forced" })
      .run()
    const onDates = () =>
      events()
        .map(({ exam }) => exam)
        .toSorted()
    await markOn("10-22", "dismissed")
    expect(onDates()).toEqual(["dismissed", "forced"])
    await markOn("10-29", null)
    expect(onDates()).toEqual(["dismissed", "forced", null])
    const hub = await openHub()
    expect(hub.exams()).toEqual(["10-15"])
  })

  it("dismisses one date that the title says is an exam", async () => {
    db.update(personalEvents).set({ title: "Partiel de sport" }).run()
    const hub = await openHub()
    expect(hub.exams()).toContain("10-15")
    await inScreens(() =>
      setClassExam(toExamTarget(hub.on("10-15"), ZONE), "dismissed"),
    )
    expect(hub.exams()).not.toContain("10-15")
    expect(hub.dismissed()).toEqual(["10-15"])
    await inScreens(() =>
      setClassExam(toExamTarget(hub.on("10-15"), ZONE), null),
    )
    expect(hub.exams()).toContain("10-15")
    expect(hub.dismissed()).toEqual([])
  })
})

describe("is written nowhere", () => {
  const put = (record: string, fields: Fields) =>
    applyToPhone({ do: "put", kind: "personalEvent", record, fields })
  const WRITES: [string, string, string, () => unknown][] = [
    [
      "the date was deleted",
      "10-22",
      "no longer shows",
      () => editDates("10-22", deletion, "this"),
    ],
    [
      "the series was deleted",
      "10-22",
      "no longer shows",
      () => editDates("10-22", deletion, "all"),
    ],
    [
      "the event was deleted",
      "10-27",
      "no longer shows",
      () => editDates("10-27", deletion, "this"),
    ],
    [
      "the event started to repeat on other days",
      "10-27",
      "no longer shows",
      () =>
        put(DENTIST.uid, {
          time: {
            startsAt: "2026-10-21T08:00:00.000Z",
            endsAt: "2026-10-21T08:30:00.000Z",
          },
          repeat: JSON.parse(otherRule({ from: "2026-10-21" })),
        }),
    ],
    [
      "a newer version gave the series a rule",
      "10-22",
      "does not know the rule",
      () =>
        put(BASKET.uid, { repeat: JSON.parse(otherRule({ unit: "moon" })) }),
    ],
  ]

  it.each(WRITES)(
    "when %s while the screen was open",
    async (_, day, message, writeElsewhere) => {
      insertOldTask("lost", "gone", 1, "Bottle")
      saveTaskOwnersAtStart()
      const event = (await openHub()).on(day)
      await signIn()
      await writeElsewhere()
      const before = dump(database)
      const queue = await readQueue()
      const target = toTaskTarget(event, ZONE)
      for (const write of [
        () => addTask(target, "Shoes"),
        () => attachTask("lost", target),
        () => setClassExam(toExamTarget(event, ZONE), "forced"),
      ])
        expect(write).toThrow(message)
      expect(dump(database)).toEqual(before)
      expect(await readQueue()).toEqual(queue)
    },
  )

  it("when one of the writes fails", async () => {
    const date = await dateOn("10-22")
    const before = dump(database)
    database.onExecute = (source) => {
      if (/^insert into "?checklist_items/iu.test(source))
        throw new Error("disk full")
    }
    try {
      expect(() => addTask(date, "Shoes")).toThrow()
    } finally {
      database.onExecute = undefined
    }
    expect(dump(database)).toEqual(before)
  })
})

describe("is written on its day when the event started to repeat", () => {
  it.each([
    ["there", "10-27", ["10-27 Dentist Shoes", "11-03 Dentist"]],
    [
      "a week before",
      "10-20",
      ["10-20 Dentist", "10-27 Dentist Shoes", "11-03 Dentist"],
    ],
  ])("%s", async (_, from, shown) => {
    const event = (await openHub()).on("10-27")
    const first = {
      ...DENTIST,
      startsAt: DENTIST.startsAt.replace("10-27", from),
      endsAt: DENTIST.endsAt.replace("10-27", from),
      repeat: otherRule({ from: `2026-${from}`, until: "2026-11-03" }),
    }
    saveEvents({ rows: [first], marks: [] })
    addTask(toTaskTarget(event, ZONE), "Shoes")
    // The task gave the date an event of its own, and the screens go there.
    expect(() => setClassExam(toExamTarget(event, ZONE), "forced")).toThrow(
      noLonger,
    )
    const own = (await openHub()).on("10-27")
    setClassExam(toExamTarget(own, ZONE), "forced")
    expect(linesShown()).toEqual(shown)
    expect((await openHub()).exams()).toEqual(["10-27"])
  })
})

describe("a date of a series that repeats no more", () => {
  // 25 October has 25 hours in Paris, and two dates of a series that is in UTC.
  const FIRST = "2026-10-24T22:30:00.000Z"
  const LAST = "2026-10-25T22:30:00.000Z"
  const daily = {
    ...BASKET,
    startsAt: FIRST,
    endsAt: "2026-10-24T22:45:00.000Z",
    repeat: otherRule({ from: "2026-10-24", unit: "day", zone: "UTC" }),
  }
  const stop = () =>
    saveEvents({ rows: [{ ...daily, repeat: null }], marks: [] })
  /** What the screen showed, before "Never" on the first date came. */
  const openThenStop = (day: string, start: string) => {
    saveEvents({ rows: [daily], marks: [] })
    const startsAt = new Date(start)
    stop()
    const place = { uid: daily.uid, day, family: daily.uid, startsAt }
    return { ...place, isOnce: false, zone: ZONE }
  }

  // Its event became an ordinary one: only the name could say which date it was.
  it.each([
    ["the one that is left", "2026-10-24", FIRST],
    ["another one on the same day", "2026-10-25", LAST],
  ])("takes no task when it was %s", (_, day, start) => {
    const target = openThenStop(day, start)
    const before = dump(database)
    expect(() => addTask(target, "Shoes")).toThrow(noLonger)
    expect(dump(database)).toEqual(before)
  })
})

describe("an event that shows once", () => {
  /** What the edits leave in the database and send to the account. */
  async function resultOf(edit: () => unknown) {
    clearAppDatabase(database)
    saveEvents({ rows: [DENTIST], marks: [] })
    await signIn()
    await edit()
    const { personal_events: rows } = dump(database)
    const nameless = (line: string) => line.replace(/[\da-f-]{36}/gu, "task")
    return { rows, queue: (await readQueue()).map(nameless) }
  }

  it("takes a task and an exam mark as before the events that repeat", async () => {
    const day = "10-27"
    const now = await resultOf(async () => {
      const event = (await openHub()).on(day)
      addTask(toTaskTarget(event, ZONE), "Card")
      setClassExam(toExamTarget(event, ZONE), "forced")
    })
    const { uid } = DENTIST
    const before = await resultOf(() => {
      writeStudentEdits([
        {
          do: "create",
          kind: "task",
          record: crypto.randomUUID(),
          fields: {
            owner: { personalEvent: uid },
            text: "Card",
            position: "a0",
          },
        },
      ])
      writeStudentEdits([
        {
          do: "change",
          kind: "personalEvent",
          record: uid,
          fields: { exam: "forced" },
        },
      ])
    })
    expect(now.queue).toEqual(before.queue)
    expect(now.rows).toEqual(before.rows)
  })
})
