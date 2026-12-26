/** @jest-environment ./jest/node-environment.js */

import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native"
import { router, useFocusEffect } from "expo-router"
import { AppState } from "react-native"

import { calendarEvents, db, personalEvents } from "@/db"
import { saveTaskPositionsAtStart } from "@/features/event-checklists"
import { addTask, removeTask } from "@/features/event-checklists/data"
import type { PersonalEventRow } from "@/features/personal-events"
import { GONE_AFTER_MS, ofSeenDate } from "@/features/personal-events/data"
import * as repository from "@/features/personal-events/data/repository"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  cutOnThe22nd,
  deletion,
  editDates,
  giveBackTheOthers,
  linesShown,
  moveBy,
  moveHours,
  rename,
  requestOn,
} from "@/test-support/series-requests"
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
  ON_FRIDAY,
  otherRule,
  replaces,
} from "@/test-support/weekly-series"

import { QuickAddTaskScreen } from "./quick-add-task-screen"

// The sheet of a task on the real database, when another device removes what is picked.

const mockParams = jest.fn((): object => ({}))
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockParams(),
}))
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

const THURSDAY = `task-add-event-${dateKey(BASKET.uid, "2026-10-29")}`
const NEXT = `task-add-event-${dateKey(BASKET.uid, "2026-11-05")}`

let database: NodeExpoDatabase
beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-10-26T08:00:00Z"),
    doNotFake: ["queueMicrotask", "nextTick", "setTimeout", "setImmediate"],
  })
  jest.clearAllMocks()
  clearAppDatabase(database)
  insertCalendars("cal-1")
  saveEvents({ rows: [BASKET], marks: [] })
  insertOldTask("lost-1", "gone", 1, "Shoes")
  saveTaskPositionsAtStart()
  mockParams.mockReturnValue({ task: "lost-1" })
})
afterEach(() => jest.useRealTimers())

async function open(row = THURSDAY) {
  const view = await render(<QuickAddTaskScreen />)
  await waitFor(() => view.getByTestId(row))
  const input = () => view.getByTestId("task-add-content-input")
  return {
    view,
    pick: (testID: string) => fireEvent.press(view.getByTestId(testID)),
    type: (text: string) => fireEvent.changeText(input(), text),
    save: () =>
      act(async () => {
        void fireEvent.press(view.getByTestId("toolbar-button-checkmark"))
        await screensToFollow()
      }),
    /** Nothing can be saved until the student picks again. */
    waits: (text: string) => {
      const button = view.getByTestId("toolbar-button-checkmark")
      expect(button).toBeDisabled()
      expect(input()).toHaveProp("value", text)
    },
  }
}
/** A date that is missing for that long never comes back by itself. */
const tooLong = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, GONE_AFTER_MS + 50))
  })
/** The app sleeps: the time goes by, and no timer runs. */
const sleep = () => jest.setSystemTime(Date.now() + 2 * GONE_AFTER_MS)
const CHANGED = "This event has changed. Open it again to continue."
/** The rows that are ticked: one at most. */
const ticked = (view: Awaited<ReturnType<typeof open>>["view"]) =>
  view
    .getAllByTestId(/^task-add-event-/u)
    .filter((row) => row.props.accessibilityState?.selected)
    .map((row) => String(row.props.testID))
const elsewhere = (change: () => void) =>
  act(async () => {
    change()
    await screensToFollow()
  })

it("keeps the text when the date that was picked is deleted", async () => {
  const { view, pick, type, save, waits } = await open()
  await pick(THURSDAY)
  await type("Shoes and water")
  await elsewhere(() => editDates("10-29", deletion, "this"))
  expect(view.queryByTestId(THURSDAY)).toBeNull()
  // No other date is picked in its place.
  expect(ticked(view)).toEqual([])
  waits("Shoes and water")
  await tooLong()
  waits("Shoes and water")
  // It is really gone: the list says enough.
  expect(view.queryByTestId("task-add-error")).toBeNull()
  const before = dump(database)
  await save()
  expect(dump(database)).toEqual(before)

  await pick(NEXT)
  await save()
  expect(router.back).toHaveBeenCalledTimes(1)
  expect(linesShown()).toContain("11-05 Basketball Shoes and water")
})

describe("the row of the date that was picked", () => {
  it("follows an event of its own to another day, twice", async () => {
    editDates("10-29", rename, "this")
    const { view, pick, type, save } = await open(NEXT)
    const [own] = view
      .getAllByTestId(/^task-add-event-/u)
      .filter((one) => within(one).queryByText("Handball"))
    const row = String(own!.props.testID)
    await pick(row)
    await type("Water bottle")
    for (const day of ["10-29", "10-30"]) {
      await elsewhere(() => editDates(day, moveBy(1), "this"))
      expect(ticked(view)).toEqual([row])
    }
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toContain("10-31 Handball Water bottle")
  })

  it("stays when all of them have new hours", async () => {
    const { view, pick, type, save } = await open()
    await pick(THURSDAY)
    await type("Water bottle")
    await elsewhere(() => editDates("10-15", moveHours(2), "all"))
    expect(ticked(view)).toEqual([THURSDAY])
    await save()
    expect(linesShown()).toContain("10-29 Basketball Water bottle")
  })

  it.each<[string, () => unknown]>([
    ["that date changes alone", () => editDates("10-29", moveBy(1), "this")],
    ["its series is cut before it", cutOnThe22nd],
    [
      "that date gets its first task",
      () => editDates("10-29", () => ({ do: "own" }), "this"),
    ],
  ])("is empty when %s, and says it", async (_, change) => {
    const { view, pick, type, save, waits } = await open()
    await pick(THURSDAY)
    await type("Water bottle")
    await elsewhere(change)
    expect(ticked(view)).toEqual([])
    waits("Water bottle")
    await tooLong()
    expect(view.getByTestId("task-add-error")).toHaveTextContent(CHANGED)
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)
    waits("Water bottle")

    // It goes where the student picks it again, and the sentence with it.
    await pick(
      String(view.getAllByTestId(/^task-add-event-/u)[0]!.props.testID),
    )
    expect(view.queryByTestId("task-add-error")).toBeNull()
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it("says that it changed when an undo made it again, once its series stopped before it", async () => {
    const until = otherRule({ until: "2026-10-15" })
    const stopped = { ...BASKET, repeat: until }
    const friday = {
      ...ON_FRIDAY,
      startsAt: "2026-10-30T17:30:00.000Z",
      endsAt: "2026-10-30T19:00:00.000Z",
      partOf: replaces("2026-10-29"),
    }
    saveEvents({ rows: [stopped, friday], marks: [] })
    const row = `task-add-event-${friday.uid}`
    const { view, pick, type, waits } = await open(row)
    await pick(row)
    await type("Water bottle")
    const again = { ...friday, uid: "friday-again" }
    await elsewhere(() => saveEvents({ rows: [stopped, again], marks: [] }))
    await tooLong()
    expect(view.getByTestId("task-add-error")).toHaveTextContent(CHANGED)
    waits("Water bottle")
  })

  it("stays on its day when the event starts to repeat", async () => {
    await elsewhere(() => saveEvents({ rows: [BASKET, DENTIST], marks: [] }))
    const { view, pick, save } = await open()
    await pick(`task-add-event-${DENTIST.uid}`)
    const repeat = otherRule({ from: "2026-10-27" })
    await elsewhere(() =>
      saveEvents({ rows: [BASKET, { ...DENTIST, repeat }], marks: [] }),
    )
    const row = `task-add-event-${dateKey(DENTIST.uid, "2026-10-27")}`
    expect(ticked(view)).toEqual([row])
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toContain("10-27 Dentist Shoes")
  })
})

/** The same edit of 29 October on two devices, each without the other one. */
const cut = (uid: string, title: string, start: string): PersonalEventRow => ({
  ...BASKET,
  uid,
  title,
  startsAt: `2026-${start}T17:30:00.000Z`,
  endsAt: `2026-${start}T19:00:00.000Z`,
  repeat: otherRule({
    from: `2026-${start}`,
    shift: start === "10-28" ? -1 : 0,
  }),
  partOf: replaces("2026-10-29"),
})

describe.each([
  ["a new task", {}],
  ["a task that lost its class", { task: "lost-1" }],
])("%s", (_name, params) => {
  beforeEach(() => mockParams.mockReturnValue(params))

  it("goes to no other event when two devices cut the series on its date", async () => {
    const { view, pick, type, save, waits } = await open()
    await pick(THURSDAY)
    await type("Water")
    const swimming = cut("one", "Swimming", "10-28")
    const handball = cut("two", "Handball", "10-29")
    await elsewhere(() =>
      saveEvents({ rows: [BASKET, swimming, handball], marks: [] }),
    )
    expect(linesShown()).toEqual(
      expect.arrayContaining(["10-28 Swimming", "10-29 Handball"]),
    )
    expect(ticked(view)).toEqual([])
    waits("Water")
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)

    await pick(`task-add-event-${dateKey("two", "2026-10-29")}`)
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toContain("10-29 Handball Water")
  })

  it("never goes to another date once its part stops and the first series goes on", async () => {
    const { view, pick, type, save, waits } = await open()
    await elsewhere(cutOnThe22nd)
    const { event: part } = requestOn("10-29", deletion)
    await pick(`task-add-event-${dateKey(part, "2026-10-29")}`)
    await type("Water")
    // The first series has that date again, and only its name is the same.
    await elsewhere(giveBackTheOthers)
    expect(view.getByTestId(THURSDAY)).toBeOnTheScreen()
    expect(ticked(view)).toEqual([])
    waits("Water")
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)

    await pick(THURSDAY)
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toEqual(
      expect.arrayContaining(["10-22 Handball", "10-29 Basketball Water"]),
    )
  })

  it("waits for a pick once the event left the list for too long", async () => {
    await elsewhere(() => saveEvents({ rows: [BASKET, DENTIST], marks: [] }))
    const { view, pick, type, save, waits } = await open()
    const row = `task-add-event-${DENTIST.uid}`
    await pick(row)
    await type("Water")
    // It is over there, and then two days later than it was.
    await elsewhere(() => editDates("10-27", moveBy(-7), "this"))
    waits("Water")
    await tooLong()
    await elsewhere(() => editDates("10-20", moveBy(9), "this"))
    expect(view.getByTestId(row)).toBeOnTheScreen()
    expect(ticked(view)).toEqual([])
    waits("Water")
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)

    await pick(row)
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toContain("10-29 Dentist Water")
  })

  it.each([
    { back: "another day", days: 9, wait: "at once", isPicked: false },
    { back: "its moment", days: 7, wait: "at once", isPicked: true },
    { back: "its moment", days: 7, wait: "after a sleep", isPicked: false },
  ])(
    "that left the list and is back on $back $wait: picked is $isPicked",
    async ({ days, wait, isPicked }) => {
      await elsewhere(() => saveEvents({ rows: [BASKET, DENTIST], marks: [] }))
      const { view, pick, type, save, waits } = await open()
      const row = `task-add-event-${DENTIST.uid}`
      await pick(row)
      await type("Water")
      await elsewhere(() => editDates("10-27", moveBy(-7), "this"))
      waits("Water")
      if (wait === "after a sleep") sleep()
      await elsewhere(() => editDates("10-20", moveBy(days), "this"))
      expect(ticked(view)).toEqual(isPicked ? [row] : [])
      const before = dump(database)
      await save()
      if (isPicked) expect(linesShown()).toContain("10-27 Dentist Water")
      else expect(dump(database)).toEqual(before)
    },
  )

  it.each([
    { day: "27", wait: "at once", isPicked: true },
    { day: "29", wait: "at once", isPicked: false },
    // The student sees the same class again: no time makes it another one.
    { day: "27", wait: "after a sleep", isPicked: true },
  ])(
    "for a class that is back on $day October $wait: picked is $isPicked",
    async ({ day, wait, isPicked }) => {
      const row = "task-add-event-C-1"
      const insert = (date: string) =>
        db
          .insert(calendarEvents)
          .values(
            classRow({
              uid: "C-1",
              start: `2026-10-${date}T09:00:00.000Z`,
              end: `2026-10-${date}T10:00:00.000Z`,
            }),
          )
          .run()
      insert("27")
      const { view, pick, type, save, waits } = await open(row)
      await pick(row)
      await type("Water")
      await elsewhere(() => db.delete(calendarEvents).run())
      waits("Water")
      if (wait === "after a sleep") sleep()
      await elsewhere(() => insert(day))
      expect(ticked(view)).toEqual(isPicked ? [row] : [])
      const before = dump(database)
      await save()
      const added = [...readTaskRows().values()].filter(
        ({ content }) => content === "Water",
      )
      if (isPicked) expect(added).toMatchObject([{ eventUid: "C-1" }])
      else expect(dump(database)).toEqual(before)
    },
  )

  it("is for no class that the school moves", async () => {
    const row = "task-add-event-C-1"
    db.insert(calendarEvents)
      .values(
        classRow({
          uid: "C-1",
          start: "2026-10-27T09:00:00.000Z",
          end: "2026-10-27T10:00:00.000Z",
        }),
      )
      .run()
    const { view, pick, type, save, waits } = await open(row)
    await pick(row)
    await type("Water")
    await elsewhere(() =>
      db
        .update(calendarEvents)
        .set({
          startsAt: "2026-10-28T09:00:00.000Z",
          endsAt: "2026-10-28T10:00:00.000Z",
        })
        .run(),
    )
    expect(ticked(view)).toEqual([])
    waits("Water")
    expect(view.getByTestId("task-add-error")).toHaveTextContent(CHANGED)
    await pick(row)
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it("is saved once, also while its sheet is slow to close", async () => {
    const { view, pick, type, save } = await open()
    await pick(THURSDAY)
    await type("Water")
    await save()
    await save()
    await fireEvent.press(view.getByTestId("toolbar-button-xmark"))
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toContain("10-29 Basketball Water")
  })

  it("stays when a task of the student here gives it an event of its own", async () => {
    const { view, pick, type, save } = await open()
    await pick(THURSDAY)
    await type("Water bottle")
    await elsewhere(() => {
      const date = ofSeenDate(requestOn("10-29", deletion))
      addTask({ ...date, zone: "Europe/Paris" }, "Whistle")
    })
    await tooLong()
    expect(ticked(view)).toHaveLength(1)
    expect(view.queryByTestId("task-add-error")).toBeNull()
    await save()
    const line = linesShown().find((one) => one.startsWith("10-29"))
    expect(line).toContain("Whistle")
    expect(line).toContain("Water bottle")
  })

  it("goes to no class that takes the id of the event that was picked", async () => {
    await elsewhere(() => saveEvents({ rows: [BASKET, DENTIST], marks: [] }))
    const { view, pick, type, save, waits } = await open()
    const row = `task-add-event-${DENTIST.uid}`
    await pick(row)
    await type("Water")
    await elsewhere(() => {
      saveEvents({ rows: [BASKET], marks: [] })
      const start = "2026-10-28T08:00:00.000Z"
      const end = "2026-10-28T10:00:00.000Z"
      db.insert(calendarEvents)
        .values(classRow({ uid: DENTIST.uid, start, end }))
        .run()
    })
    expect(view.getByTestId(row)).not.toBeSelected()
    waits("Water")
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)
  })
})

/** The read of one event is held back until `release`, or fails. The list has its own. */
function holdRead(uid: string, fails: boolean) {
  const select = repository.selectPersonalEventRow
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const read = jest
    .spyOn(repository, "selectPersonalEventRow")
    .mockImplementation((id, ...others) => {
      const query = select(id, ...others)
      const isOfScreen = others.length === 0
      if (id !== uid || !isOfScreen) return query
      const answer = query.then.bind(query)
      const fail = () => {
        throw new Error("cannot read")
      }
      jest
        .spyOn(query, "then")
        .mockImplementation((onRead, onError) =>
          fails
            ? Promise.resolve().then(fail).then(onRead, onError)
            : held.then(() => answer(onRead, onError)),
        )
      if (fails) query.all = fail
      return query
    })
  return { release, restore: () => (release(), read.mockRestore()) }
}

describe.each([
  ["is not there yet", false],
  ["failed", true],
])("while the read of the event that was picked %s", (_name, fails) => {
  const insertClass = (day: string) =>
    db
      .insert(calendarEvents)
      .values(
        classRow({
          uid: "C-1",
          start: `2026-10-${day}T09:00:00.000Z`,
          end: `2026-10-${day}T10:00:00.000Z`,
        }),
      )
      .run()
  const insertDentist = (day: string) =>
    saveEvents({
      rows: [
        BASKET,
        {
          ...DENTIST,
          startsAt: DENTIST.startsAt.replace("10-27", `10-${day}`),
          endsAt: DENTIST.endsAt.replace("10-27", `10-${day}`),
        },
      ],
      marks: [],
    })
  const kinds = [
    {
      kind: "a class",
      uid: "C-1",
      insert: insertClass,
      remove: () => db.delete(calendarEvents).run(),
    },
    {
      kind: "an event of the student",
      uid: DENTIST.uid,
      insert: insertDentist,
      remove: () => saveEvents({ rows: [BASKET], marks: [] }),
    },
  ]
  const returns = [
    { day: "27", wait: "at once", isPicked: true },
    { day: "29", wait: "at once", isPicked: false },
    { day: "27", wait: "after half a second", isPicked: false },
  ]
  it.each(
    kinds.flatMap((one) =>
      returns.map((other) => ({
        ...one,
        ...other,
        // The same class is the one that was picked, whenever it is back.
        isPicked:
          other.isPicked || (one.kind === "a class" && other.day === "27"),
      })),
    ),
  )(
    "$kind that left the list and is back on $day October $wait: picked is $isPicked",
    async ({ uid, insert, remove, day, wait, isPicked }) => {
      mockParams.mockReturnValue({})
      insert("27")
      const read = holdRead(uid, fails)
      try {
        const row = `task-add-event-${uid}`
        const { view, pick, type, save, waits } = await open(row)
        await pick(row)
        await type("Water")
        expect(ticked(view)).toEqual([row])
        await elsewhere(remove)
        waits("Water")
        if (wait !== "at once") await tooLong()
        await elsewhere(() => insert(day))
        await elsewhere(read.release)
        expect(ticked(view)).toEqual(isPicked ? [row] : [])
        await save()
        const added = [...readTaskRows().values()].filter(
          ({ content }) => content === "Water",
        )
        expect(added.map(({ eventUid }) => eventUid)).toEqual(
          isPicked ? [uid] : [],
        )
      } finally {
        read.restore()
      }
    },
  )
})

/** The reads of one event by a screen, which fail between `fail` and `work`. */
function followReads(uid: string) {
  const select = repository.selectPersonalEventRow
  let fails = false
  const read = jest
    .spyOn(repository, "selectPersonalEventRow")
    .mockImplementation((id, ...others) => {
      const query = select(id, ...others)
      if (id !== uid || others.length > 0) return query
      const all = query.all.bind(query)
      query.all = () => {
        if (fails) throw new Error("cannot read")
        return all()
      }
      return query
    })
  return {
    fail: () => {
      fails = true
    },
    work: () => {
      fails = false
    },
    restore: () => read.mockRestore(),
  }
}

// The list is read on its own, and its row has the name of the date on whatever day.
describe("all the dates have moved, and the read of their series failed", () => {
  let reads: ReturnType<typeof followReads>
  beforeEach(() => {
    reads = followReads(BASKET.uid)
  })
  afterEach(() => reads.restore())
  const atThursday = `task-add-event-${dateKey(BASKET.uid, "2026-10-22")}`
  it.each([
    { by: "a week", hours: 168, picked: [atThursday], day: ["10-29"] },
    { by: "a day", hours: 24, picked: [], day: [] },
    { by: "an hour", hours: 1, picked: [THURSDAY], day: ["10-29"] },
  ])(
    "by $by: a task goes to the day that was picked, or waits",
    async ({ hours, picked, day }) => {
      mockParams.mockReturnValue({})
      const { view, pick, type, save } = await open()
      await pick(THURSDAY)
      await type("Water")
      reads.fail()
      await elsewhere(() => editDates("10-29", moveHours(hours), "all"))
      // No other day is ticked meanwhile.
      expect(ticked(view)).toEqual(hours === 1 ? [THURSDAY] : [])
      reads.work()
      await elsewhere(() => {
        const rows = db.select().from(personalEvents).all()
        saveEvents({ rows: [...rows, DENTIST], marks: [] })
      })
      expect(ticked(view)).toEqual(picked)
      await save()
      const written = linesShown().filter((line) => line.includes("Water"))
      expect(written).toEqual(day.map((one) => `${one} Basketball Water`))
    },
  )

  it("writes nothing while it cannot be read, and says that it changed", async () => {
    mockParams.mockReturnValue({})
    const { view, pick, type, save, waits } = await open()
    await pick(THURSDAY)
    await type("Water")
    reads.fail()
    await elsewhere(() => editDates("10-29", moveBy(7), "all"))
    const before = dump(database)
    await save()
    await tooLong()
    waits("Water")
    expect(view.getByTestId("task-add-error")).toHaveTextContent(CHANGED)
    expect(dump(database)).toEqual(before)
  })
})

it("keeps the text when the class that was picked is gone", async () => {
  db.insert(calendarEvents)
    .values(
      classRow({
        uid: "C-1",
        start: "2026-10-28T08:00:00.000Z",
        end: "2026-10-28T10:00:00.000Z",
      }),
    )
    .run()
  const { view, pick, save, waits, type } = await open()
  await waitFor(() => view.getByTestId("task-add-event-C-1"))
  await pick("task-add-event-C-1")
  await type("Shoes and water")
  await elsewhere(() => db.delete(calendarEvents).run())
  waits("Shoes and water")
  await save()
  expect(router.back).not.toHaveBeenCalled()
  expect(readTaskRows().get("lost-1")).toMatchObject({ content: "Shoes" })
})

it.each(["an event of the student", "a class"])(
  "picks nothing once %s is over",
  async (kind) => {
    const time = {
      start: "2026-10-26T07:00:00.000Z",
      end: "2026-10-26T08:01:00.000Z",
    }
    if (kind === "a class")
      db.insert(calendarEvents)
        .values(classRow({ uid: "now", ...time }))
        .run()
    else {
      const { start: startsAt, end: endsAt } = time
      saveEvents({
        rows: [BASKET, { ...DENTIST, uid: "now", startsAt, endsAt }],
        marks: [],
      })
    }
    AppState.currentState = "active"
    const { view, pick, type, save, waits } = await open()
    await pick("task-add-event-now")
    await type("Shoes and water")
    expect(view.getByTestId("toolbar-button-checkmark")).toBeEnabled()
    // Two minutes later, when the clock of the list ticks.
    await elsewhere(() => {
      jest.setSystemTime(new Date("2026-10-26T08:02:00Z"))
      const [readClock] = jest.mocked(useFocusEffect).mock.lastCall!
      const stop = readClock()
      if (typeof stop === "function") stop()
    })
    expect(view.queryByTestId("task-add-event-now")).toBeNull()
    waits("Shoes and water")
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)
    expect(router.back).not.toHaveBeenCalled()
  },
)

it("does not say that it worked when the task itself is gone", async () => {
  const { view, pick, type } = await open()
  await pick(THURSDAY)
  await type("Shoes and water")
  const button = view.getByTestId("toolbar-button-checkmark")
  await act(async () => {
    // Pressed before the sheet is drawn again.
    removeTask("lost-1")
    void fireEvent.press(button)
    await screensToFollow()
  })
  expect(router.back).not.toHaveBeenCalled()
  expect(readTaskRows().size).toBe(0)
  expect(linesShown()).toHaveLength(10)
  expect(view.getByTestId("task-add-content-input")).toHaveProp(
    "value",
    "Shoes and water",
  )
})
