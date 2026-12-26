/** @jest-environment ./jest/node-environment.js */

import { dateMarks, db, personalEvents } from "@/db"
import { setClassExam, undoMarks } from "@/features/class-marks/data"
import { addTask, attachTask } from "@/features/event-checklists/data"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { changeEvent, deleteEvent } from "@/test-support/personal-event-edits"
import { ownerOf, saveEvents } from "@/test-support/task-database"
import {
  BASKET,
  DENTIST,
  ON_FRIDAY,
  otherRule,
  WEEKLY_SERIES,
} from "@/test-support/weekly-series"

import { UnknownRuleError } from "./read-only"
import { getById } from "./repository"
import { EventChangedError } from "./series-edits"

// This version shows an event whose rule it does not know, and does not write it. And an id
// alone never puts a task or a mark on a series: it would be on all its dates.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  saveEvents(WEEKLY_SERIES)
})

const read = (uid: string) =>
  db
    .select()
    .from(personalEvents)
    .all()
    .find((row) => row.uid === uid)

describe("a date of an event that repeats", () => {
  it("keeps a series whose rule this version cannot read", async () => {
    const repeat = otherRule({ unit: "moon" })
    saveEvents({ rows: [{ ...BASKET, repeat }], marks: [] })
    const before = dump(database)
    await expect(
      changeEvent({ uid: BASKET.uid }, { title: "Gym" }),
    ).rejects.toThrow(UnknownRuleError)
    await expect(deleteEvent({ uid: BASKET.uid })).rejects.toThrow(
      UnknownRuleError,
    )
    expect(dump(database)).toEqual(before)
  })

  it("takes no task and no exam mark by its id alone, which would be on every date", () => {
    const task = addTask(DENTIST.uid, "Card")
    const before = dump(database)
    expect(() => addTask(BASKET.uid, "Shoes")).toThrow(EventChangedError)
    expect(() => attachTask(task, BASKET.uid)).toThrow(EventChangedError)
    expect(() => setClassExam(BASKET.uid, "forced")).toThrow(EventChangedError)
    expect(dump(database)).toEqual(before)
  })

  it.each([
    ["the mark that was taken away", "forced", null],
    ["the state before the mark", null, "forced"],
  ] as const)(
    "does not get back %s when it was an event of its own",
    (_, before, after) => {
      setClassExam(DENTIST.uid, before)
      const undo = setClassExam(DENTIST.uid, after)
      // From another device, while the undo is still on screen.
      saveEvents({ rows: [{ ...DENTIST, repeat: BASKET.repeat }], marks: [] })
      const stored = dump(database)
      expect(() => undoMarks(undo)).toThrow(EventChangedError)
      expect(dump(database)).toEqual(stored)
    },
  )

  it("gives back the mark of an event that is still on its own", () => {
    setClassExam(DENTIST.uid, "forced")
    undoMarks(setClassExam(DENTIST.uid, null))
    expect(read(DENTIST.uid)?.exam).toBe("forced")
  })

  it("takes a task and an exam mark on a changed date, an event of its own", () => {
    const task = addTask(ON_FRIDAY.uid, "Shoes")
    expect(ownerOf(task)).toEqual({ personalEvent: ON_FRIDAY.uid })
    setClassExam(ON_FRIDAY.uid, "forced")
    expect(read(ON_FRIDAY.uid)?.exam).not.toBeNull()
    expect(read(BASKET.uid)?.exam).toBeNull()
  })
})

it("changes and deletes an event that shows once, as before", async () => {
  await changeEvent({ uid: DENTIST.uid }, { title: "Orthodontist" })
  expect(read(DENTIST.uid)?.title).toBe("Orthodontist")
  await deleteEvent({ uid: DENTIST.uid })
  expect(read(DENTIST.uid)).toBeUndefined()
})

describe("what is said of a date", () => {
  const seriesAt = async (uid: string, day?: string) =>
    (await getById(uid, day))?.series

  it("has the rule on every date, and tells a changed one apart", async () => {
    expect(await seriesAt(BASKET.uid, "2026-10-29")).toMatchObject({
      rule: { unit: "week", every: 1, until: "2026-12-17" },
      isOwn: false,
      isChanged: false,
    })
    expect(await seriesAt(ON_FRIDAY.uid, "2026-10-22")).toMatchObject({
      rule: { unit: "week" },
      isOwn: true,
      isChanged: true,
    })
    expect(await seriesAt(DENTIST.uid)).toBeUndefined()
  })

  it("is not changed when only a task gave the date its own event", async () => {
    const sameHours = {
      startsAt: "2026-10-22T16:30:00.000Z",
      endsAt: "2026-10-22T18:00:00.000Z",
    }
    saveEvents({
      ...WEEKLY_SERIES,
      rows: [BASKET, { ...ON_FRIDAY, ...sameHours }],
    })
    expect(await seriesAt(ON_FRIDAY.uid, "2026-10-22")).toMatchObject({
      isOwn: true,
      isChanged: false,
    })
  })

  it("is nothing once the series does not give this day any more", async () => {
    db.delete(dateMarks).run()
    saveEvents({
      rows: [{ ...BASKET, repeat: otherRule({ every: 2 }) }, ON_FRIDAY],
      marks: [],
    })
    expect(await seriesAt(ON_FRIDAY.uid, "2026-10-22")).toBeUndefined()
  })
})
