/** @jest-environment ./jest/node-environment.js */

import type {
  SeriesAnswer,
  SeriesRequest,
} from "@timecalendar/client-core/events"
import {
  THURSDAYS_AND_SATURDAYS,
  WITH_FRIDAYS,
} from "@timecalendar/client-core/test/tasksOfAnswers"

import { db, personalEvents, writeStudentEdits } from "@/db"
import { addTask } from "@/features/event-checklists/data"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { storeContent } from "@/test-support/series-content"
import {
  ask,
  cutOnThe22nd,
  deletion,
  editDates,
  giveBackTheOthers,
  linesShown,
  moveBy,
  moveHours,
  rename,
  requestOn,
  ZONE,
} from "@/test-support/series-requests"
import { applyToPhone, readQueue, signIn } from "@/test-support/sync-memory"
import { readTaskRows, saveEvents } from "@/test-support/task-database"
import {
  BASKET,
  DENTIST,
  otherRule,
  replaces,
} from "@/test-support/weekly-series"

import { ofSeenDate, type PersonalEventRow, toDateOnScreen } from "./dates"
import {
  askSeries,
  type DateToHold,
  editSeries,
  EventChangedError,
  holdDate,
} from "./series-edits"

// Something else writes to the database while a question is open: a sync, or another screen.
// What the student answered to is not there any more, so nothing is written.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const THURSDAYS = ["10-15", "10-22", "10-29", "11-05", "11-12"]
const named = (days: readonly string[], title = "Basketball") =>
  days.map((day) => `${day} ${title}`)

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-10-12T08:00:00Z") })
  clearAppDatabase(database)
  const repeat = otherRule({ until: "2026-11-12" })
  saveEvents({ rows: [{ ...BASKET, repeat }], marks: [] })
})
afterEach(() => void jest.useRealTimers())

/** Another device removed the date of the series. */
const removeDate = (day: string) =>
  applyToPhone({
    do: "put",
    kind: "dateMark",
    record: `basket ${day}`,
    fields: { date: { event: BASKET.uid, day }, hidden: true },
  })

const ELSEWHERE: [string, () => unknown][] = [
  ["its date is removed", () => removeDate("2026-10-29")],
  ["it is on another day", () => editDates("10-15", moveBy(1), "all")],
  ["the series is cut", () => editDates("11-05", rename, "following")],
  ["one more date goes", () => editDates("11-12", deletion, "this")],
  ["all is deleted", () => editDates("10-15", deletion, "all")],
]

const isThere = ([name]: (typeof ELSEWHERE)[number]) =>
  name === "the series is cut" || name === "one more date goes"
const GONE: typeof ELSEWHERE = [
  ...ELSEWHERE.filter((one) => !isThere(one)),
  [
    "the series is cut before it",
    () => editDates("10-22", rename, "following"),
  ],
  ["it is changed", () => editDates("10-29", rename, "this")],
]

describe("the answer to a question, once", () => {
  it.each(ELSEWHERE)("%s, writes nothing", async (_, writeElsewhere) => {
    await signIn()
    const request = requestOn("10-29", deletion)
    const asked = ask(request)
    await writeElsewhere()
    const before = dump(database)
    const queue = await readQueue()
    expect(editSeries(request, asked, "following", ZONE).status).not.toBe(
      "saved",
    )
    expect(dump(database)).toEqual(before)
    expect(await readQueue()).toEqual(queue)
  })

  it.each<[SeriesAnswer, number]>([
    ["all", 1],
    ["this", 1],
  ])("a task more would go with %s, tells it first", async (answer, tasks) => {
    await signIn()
    const request = requestOn("10-15", deletion)
    const asked = ask(request)
    await applyToPhone({
      do: "put",
      kind: "task",
      record: "ball",
      fields: { owner: { personalEvent: BASKET.uid }, text: "Ball" },
    })
    const result = editSeries(request, asked, answer, ZONE)
    const again = result.status === "asked" ? result.asked : null
    expect(again?.question).toMatchObject({
      answers: expect.arrayContaining([
        expect.objectContaining({ answer, tasks }),
      ]),
    })
    expect(linesShown()[0]).toBe("10-15 Basketball Ball")
  })

  it("a task takes the place of another one, tells it first", async () => {
    await signIn()
    const putTask = (record: string) =>
      applyToPhone({
        do: "put",
        kind: "task",
        record,
        fields: { owner: { personalEvent: BASKET.uid }, text: record },
      })
    await putTask("ball")
    const request = requestOn("10-15", deletion)
    const asked = ask(request)
    await applyToPhone({ do: "remove", kind: "task", record: "ball" })
    await putTask("shoes")
    expect(editSeries(request, asked, "all", ZONE).status).toBe("asked")
    expect(linesShown()[0]).toBe("10-15 Basketball shoes")
  })

  it("another day of the series has the task to delete, tells it first", async () => {
    await signIn()
    clearAppDatabase(database)
    storeContent(WITH_FRIDAYS)
    const request = requestOn("10-15", deletion)
    const asked = ask(request)
    await applyToPhone({
      do: "put",
      kind: "personalEvent",
      record: "basket",
      fields: { repeat: THURSDAYS_AND_SATURDAYS },
    })
    expect(editSeries(request, asked, "all", ZONE).status).toBe("asked")
    expect(linesShown()).toEqual(
      expect.arrayContaining(["10-30 Basket Ball", "10-31 Basket Shoes"]),
    )
  })

  it("the other days are others, is for the days that are asked again", () => {
    const request = requestOn("10-29", deletion)
    const asked = ask(request)
    editDates("11-12", deletion, "this")
    const result = editSeries(request, asked, "following", ZONE)
    const again = result.status === "asked" ? result.asked : null
    const last = again?.dates.following?.last?.startsAt.toISOString()
    expect(last).toContain("2026-11-05")
    // The student saw these ones.
    expect(editSeries(request, again!, "following", ZONE).status).toBe("saved")
    expect(linesShown()).toEqual(named(THURSDAYS.slice(0, 2)))
  })

  it("the hours are others, is for the same day at its new hour", () => {
    const request = requestOn("10-29", deletion)
    editDates("10-15", moveHours(2), "all")
    expect(editSeries(request, ask(request), "this", ZONE).status).toBe("saved")
    expect(linesShown()).toEqual(
      named(THURSDAYS.filter((day) => day !== "10-29")),
    )
  })

  it("a date is over, is still good", () => {
    const request = requestOn("10-29", deletion)
    const asked = ask(request)
    expect(asked.dates.all?.past).toBe(0)
    jest.setSystemTime(new Date("2026-10-23T08:00:00Z"))
    expect(editSeries(request, asked, "all", ZONE).status).toBe("saved")
    expect(linesShown()).toEqual([])
  })
})

it.each<SeriesAnswer>(["this", "following", "all"])(
  "keeps nothing of an answer (%s) when one of its writes fails",
  (answer) => {
    const request = requestOn("10-29", moveBy(1))
    const asked = ask(request)
    const before = dump(database)
    const edit = (failsAt: number) => {
      let writes = 0
      database.onExecute = (source) => {
        if (!/^(?:insert into|update|delete from) /iu.test(source)) return
        writes += 1
        if (writes === failsAt) throw new Error("disk full")
      }
      try {
        return editSeries(request, asked, answer, ZONE)
      } finally {
        database.onExecute = undefined
      }
    }
    let failures = 0
    for (;;) {
      try {
        edit(failures + 1)
        break
      } catch {
        failures += 1
        expect(dump(database)).toEqual(before)
      }
    }
    expect(failures).toBeGreaterThan(0)
    expect(linesShown()).toContain("10-30 Basketball")
  },
)

const eventsOf = () => db.select().from(personalEvents).all()
const dateOn = (day: string): DateToHold => ({
  ...ofSeenDate(requestOn(day, deletion)),
  zone: ZONE,
})
const hold = (date: DateToHold) => db.transaction((tx) => holdDate(tx, date))

describe("a date that takes a task or an exam mark", () => {
  it("becomes an event of its own, once, and nothing of it shows", () => {
    const opened = dateOn("10-29")
    const own = hold(opened)
    expect(own).not.toBe(BASKET.uid)
    expect(eventsOf()).toHaveLength(2)
    expect(linesShown()).toEqual(named(THURSDAYS))
    addTask(own, "Shoes")
    expect(linesShown()).toEqual([
      "10-15 Basketball",
      "10-22 Basketball",
      "10-29 Basketball Shoes",
      "11-05 Basketball",
      "11-12 Basketball",
    ])
    expect(hold(dateOn("10-29"))).toBe(own)
    // A screen that still shows the date of the series was not told.
    expect(() => hold(opened)).toThrow(EventChangedError)
    expect(eventsOf()).toHaveLength(2)
  })

  it.each(GONE)("is refused once %s", async (_, writeElsewhere) => {
    await signIn()
    const date = dateOn("10-29")
    await writeElsewhere()
    const before = dump(database)
    expect(() => hold(date)).toThrow(EventChangedError)
    expect(dump(database)).toEqual(before)
  })

  it("is still the date of its day at another hour", () => {
    const date = dateOn("10-29")
    editDates("10-15", moveHours(2), "all")
    addTask(hold(date), "Shoes")
    expect(linesShown()[2]).toBe("10-29 Basketball Shoes")
  })

  it("is refused once two devices cut the series there, and none is that event", async () => {
    await signIn()
    const date = dateOn("10-29")
    const cut = (record: string, title: string, shift: number) => ({
      do: "put" as const,
      kind: "personalEvent" as const,
      record,
      fields: {
        title,
        color: BASKET.color,
        time: {
          startsAt: `2026-10-${29 + shift}T17:30:00.000Z`,
          endsAt: `2026-10-${29 + shift}T19:00:00.000Z`,
        },
        repeat: JSON.parse(
          otherRule({ from: `2026-10-${29 + shift}`, shift, until: null }),
        ),
        partOf: JSON.parse(replaces("2026-10-29")),
      },
    })
    await applyToPhone(
      {
        do: "put",
        kind: "personalEvent",
        record: BASKET.uid,
        fields: { repeat: JSON.parse(otherRule({ until: "2026-10-22" })) },
      },
      cut("one", "Swimming", -1),
      cut("two", "Handball", 0),
    )
    expect(linesShown().slice(2, 4)).toEqual([
      "10-28 Swimming",
      "10-29 Handball",
    ])
    const before = dump(database)
    expect(() => hold(date)).toThrow(EventChangedError)
    expect(dump(database)).toEqual(before)
    // What shows now has a name of its own.
    const own = hold(dateOn("10-29"))
    expect(eventsOf().find(({ uid }) => uid === own)?.title).toBe("Handball")
  })

  it("stays the same event when it shows once", () => {
    saveEvents({ rows: [DENTIST], marks: [] })
    const before = dump(database)
    expect(hold(dateOn("10-27"))).toBe(DENTIST.uid)
    expect(dump(database)).toEqual(before)
  })
})

describe("a date whose part stops before it, while the first series goes on", () => {
  beforeEach(() => void cutOnThe22nd())

  it("takes neither the deletion nor the task: it is not that event", () => {
    const request = requestOn("10-29", deletion)
    const asked = ask(request)
    const date = dateOn("10-29")
    giveBackTheOthers()
    expect(linesShown()).toEqual(
      expect.arrayContaining(["10-22 Handball", "10-29 Basketball"]),
    )
    const before = dump(database)
    expect(editSeries(request, asked, "this", ZONE)).toEqual({
      status: "changed",
    })
    expect(() => addTask(date, "Shoes")).toThrow(EventChangedError)
    expect(dump(database)).toEqual(before)
  })
})

describe("an event that shows once", () => {
  beforeEach(async () => {
    await signIn()
    saveEvents({ rows: [DENTIST], marks: [] })
    addTask(DENTIST.uid, "Card")
  })
  const snapshot = async () => {
    const { checklist_items: tasks, personal_events: events } = dump(database)
    const [card] = readTaskRows().keys()
    const queue = (await readQueue()).map((line) =>
      line.replace(String(card), "card"),
    )
    return { tasks, events, queue }
  }

  it("is changed as before the events that repeat", async () => {
    const { edit, ...seen } = requestOn("10-27", rename)
    const request = { ...seen, edit }
    const asked = ask(request)
    expect(asked.question).toMatchObject({ ask: "nothing", answer: "this" })
    expect(editSeries(request, asked, "this", ZONE)).toEqual({
      status: "saved",
      shown: seen,
    })
    const after = await snapshot()

    clearAppDatabase(database)
    await signIn()
    saveEvents({ rows: [DENTIST], marks: [] })
    addTask(DENTIST.uid, "Card")
    writeStudentEdits([
      {
        do: "change",
        kind: "personalEvent",
        record: DENTIST.uid,
        fields: { title: "Handball" },
        details: { exportedAt: new Date().toISOString() },
      },
    ])
    const { tasks, events, queue } = await snapshot()
    expect(after.events).toEqual(events)
    expect(after.queue).toEqual(queue)
    expect(after.tasks).toHaveLength(tasks!.length)
  })

  it("is deleted with its tasks, without a question", async () => {
    const [card] = readTaskRows().keys()
    const request = requestOn("10-27", deletion)
    const asked = ask(request)
    expect(asked.question.ask).toBe("nothing")
    expect(editSeries(request, asked, "this", ZONE)).toEqual({
      status: "saved",
      shown: null,
    })
    expect(await snapshot()).toMatchObject({
      tasks: [],
      events: [],
      // With the task that was on the screen.
      queue: [`delete personalEvent ${DENTIST.uid} ${card}`],
    })
    expect(askSeries(request, ZONE)).toEqual({ status: "gone" })
  })

  it("stays when it is not on the day of the screen", () => {
    const request = requestOn("10-27", deletion)
    const asked = ask(request)
    editDates("10-27", moveBy(2), "this")
    expect(askSeries(request, ZONE)).toEqual({ status: "changed" })
    expect(editSeries(request, asked, "this", ZONE)).toEqual({
      status: "changed",
    })
    expect(linesShown()).toEqual(["10-29 Dentist Card"])
  })

  it("is asked again once it repeats elsewhere", async () => {
    const request = requestOn("10-27", deletion)
    const asked = ask(request)
    await applyToPhone({
      do: "put",
      kind: "personalEvent",
      record: DENTIST.uid,
      fields: {
        repeat: JSON.parse(
          otherRule({ from: "2026-10-27", until: "2026-11-03" }),
        ),
      },
    })
    const result = editSeries(request, asked, "this", ZONE)
    expect(result).toMatchObject({
      status: "asked",
      asked: { question: { ask: "choose" } },
    })
    expect(linesShown()).toHaveLength(2)
  })
})

describe("two events of an older version, whose ids differ by blanks", () => {
  const LIBRARY = { ...DENTIST, uid: " dentist ", title: "Library" }
  const ON_WEDNESDAY = {
    startsAt: "2026-10-28T09:00:00.000Z",
    endsAt: "2026-10-28T09:30:00.000Z",
  }
  const requestFor = (startsAt: string): SeriesRequest => ({
    event: "dentist",
    isOnce: true,
    shownAt: new Date(startsAt),
    name: null,
    edit: { do: "delete" },
  })
  const onScreen = ({ uid, startsAt }: PersonalEventRow): DateToHold => ({
    ...toDateOnScreen({ uid, startsAt: new Date(startsAt) }),
    zone: ZONE,
  })
  const titles = () => eventsOf().map(({ title }) => title)

  it.each([
    ["on another day", ON_WEDNESDAY],
    [
      "on the same day",
      { ...ON_WEDNESDAY, startsAt: "2026-10-27T08:00:00.000Z" },
    ],
  ])("are never taken for one another, %s", (_, time) => {
    saveEvents({ rows: [LIBRARY, { ...DENTIST, ...time }], marks: [] })
    const before = dump(database)
    // The writer reaches the exact id: nothing can be written to the other one.
    const library = requestFor(LIBRARY.startsAt)
    expect(askSeries(library, ZONE)).toEqual({ status: "changed" })
    expect(() => hold(onScreen(LIBRARY))).toThrow(EventChangedError)
    expect(dump(database)).toEqual(before)

    const dentist = requestFor(time.startsAt)
    expect(editSeries(library, ask(dentist), "this", ZONE)).toEqual({
      status: "changed",
    })
    expect(titles()).toEqual(["Library", "Dentist"])
    expect(editSeries(dentist, ask(dentist), "this", ZONE).status).toBe("saved")
    expect(titles()).toEqual(["Library"])
    // Alone, it is found by its id.
    expect(editSeries(library, ask(library), "this", ZONE).status).toBe("saved")
    expect(titles()).toEqual([])
  })

  it("are both left alone when nothing on the screen tells them apart", () => {
    saveEvents({ rows: [LIBRARY, DENTIST], marks: [] })
    const before = dump(database)
    expect(askSeries(requestFor(DENTIST.startsAt), ZONE)).toEqual({
      status: "changed",
    })
    for (const event of [LIBRARY, DENTIST])
      expect(() => hold(onScreen(event))).toThrow(EventChangedError)
    expect(dump(database)).toEqual(before)
  })
})
