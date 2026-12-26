/** @jest-environment ./jest/node-environment.js */
import { act, renderHook } from "@testing-library/react-native"
import * as events from "@timecalendar/client-core/events"
import type { SyncOperation } from "@timecalendar/client-core/sync"
import { useEffect } from "react"

import { calendarEvents, db, writeSyncOperations } from "@/db"
import { usePersonalEventRowsInRange } from "@/features/personal-events"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  saveEvents,
} from "@/test-support/task-database"
import { BASKET, BASKET_RULE, dateKey } from "@/test-support/weekly-series"

import { epochDayOfKey } from "./epoch-day"
import { eventKey } from "./event-date"
import { type PageIndex, pageIndexOfDay, type PageSpace } from "./page-index"
import { usePagePresenter } from "./page-presenter"
import { useCalendarWindow } from "./use-calendar-window"

// What a sync brings, on the pages of an open calendar.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.mock("@timecalendar/client-core/events", () => {
  const real = jest.requireActual<typeof events>(
    "@timecalendar/client-core/events",
  )
  return { ...real, datesBetween: jest.fn(real.datesBetween) }
})
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const WEEK: PageSpace = { mode: "week", firstWeekday: 1 }
const pageOf = (day: string) => pageIndexOfDay(WEEK, epochDayOfKey(day))
const WEEK_BEFORE = pageOf("2026-10-26")
/** Its Thursday is 5 November. */
const PAGE = pageOf("2026-11-02")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values(classRow({ uid: "class-1", title: "Algo" }))
    .run()
  saveEvents({ rows: [BASKET], marks: [] })
})

async function openCalendar() {
  const view = await renderHook(
    ({ zone }: { zone: string }) => {
      const { store, snapshot } = useCalendarWindow({
        displayZone: zone,
        firstWeekday: 1,
      })
      const present = usePagePresenter({
        snapshot,
        space: WEEK,
        locale: "fr",
        displayZone: zone,
        showWeekends: true,
      })
      useEffect(() => store.ensure(WEEK, PAGE), [store])
      return present
    },
    { initialProps: { zone: "Europe/Paris" } },
  )
  const settle = () => act(() => new Promise((done) => setTimeout(done, 50)))
  await settle()
  const page = (index: PageIndex) => view.result.current(index)
  return {
    page,
    tiles: (index: PageIndex) =>
      page(index).columns.flatMap(({ key, tiles }) =>
        tiles.map(
          (tile) => `${key} ${tile.timeLabel} ${eventKey(tile.identity)}`,
        ),
      ),
    receive: async (...operations: SyncOperation[]) => {
      await act(() => writeSyncOperations(operations))
      await settle()
    },
    moveTo: async (zone: string) => {
      await view.rerender({ zone })
      await settle()
    },
  }
}

const THURSDAY = `2026-11-05 18:30 – 20:00 ${dateKey("basket", "2026-11-05")}`

const markOf = (hidden: boolean): SyncOperation => ({
  do: "put",
  kind: "dateMark",
  record: "mark-1",
  fields: { date: { event: "basket", day: "2026-11-05" }, hidden },
})
const eventOf = (record: string, fields: object): SyncOperation =>
  ({
    do: "put",
    kind: "personalEvent",
    record,
    fields: { title: "Basketball", color: "#E91E63", ...fields },
  }) as SyncOperation

it("hides a date when a mark arrives alone, and leaves the other week as it was", async () => {
  const { page, tiles, receive } = await openCalendar()
  const before = page(WEEK_BEFORE)
  expect(tiles(PAGE)).toEqual([THURSDAY])
  await receive(markOf(true))
  expect(tiles(PAGE)).toEqual([])
  expect(page(WEEK_BEFORE)).toBe(before)
  await receive(markOf(false))
  expect(tiles(PAGE)).toEqual([THURSDAY])
})

it("moves a date when its changed date arrives alone, also after its mark", async () => {
  const { tiles, receive } = await openCalendar()
  const friday = eventOf("friday", {
    time: {
      startsAt: "2026-11-06T17:30:00Z",
      endsAt: "2026-11-06T19:00:00Z",
    },
    partOf: { event: "basket", day: "2026-11-05" },
  })
  const moved = `2026-11-06 18:30 – 20:00 ${dateKey("friday", "2026-11-05")}`
  await receive(friday)
  expect(tiles(PAGE)).toEqual([moved])
  await receive(markOf(true))
  expect(tiles(PAGE)).toEqual([moved])
  await receive({ do: "remove", kind: "personalEvent", record: "friday" })
  // The mark still hides it.
  expect(tiles(PAGE)).toEqual([])
})

it("ends a series when the part after it arrives alone", async () => {
  const { tiles, receive } = await openCalendar()
  await receive(
    eventOf("part-2", {
      time: {
        startsAt: "2026-11-05T09:00:00Z",
        endsAt: "2026-11-05T10:00:00Z",
      },
      repeat: { ...BASKET_RULE, from: "2026-11-05" },
      partOf: { event: "basket", day: "2026-11-05" },
    }),
  )
  expect(tiles(PAGE)).toEqual([
    `2026-11-05 10:00 – 11:00 ${dateKey("part-2", "2026-11-05")}`,
  ])
})

it("shows the hours of the new zone when the phone changes its own", async () => {
  const { tiles, receive, moveTo } = await openCalendar()
  await moveTo("Asia/Tokyo")
  // 18:30 in Paris is the night after in Tokyo.
  expect(tiles(PAGE)).toEqual([
    `2026-11-06 02:30 – 04:00 ${dateKey("basket", "2026-11-05")}`,
  ])
  await receive(markOf(true))
  expect(tiles(PAGE)).toEqual([])
  await moveTo("Europe/Paris")
  expect(tiles(PAGE)).toEqual([])
})

it("does not work out the dates again for a screen that opens over it", async () => {
  const { page, receive } = await openCalendar()
  await receive(markOf(true))
  const compute = jest.mocked(events.datesBetween)
  compute.mockClear()

  // It has no row before its first read, which is not a student without a series.
  const range = {
    from: new Date("2026-11-02T00:00:00.000Z"),
    to: new Date("2026-11-16T00:00:00.000Z"),
  }
  const { result } = await renderHook(() => usePersonalEventRowsInRange(range))
  await act(() => new Promise((done) => setTimeout(done, 50)))
  expect(result.current.rows.map((row) => eventKey(row))).toEqual([
    dateKey("basket", "2026-11-12"),
  ])
  await receive(
    eventOf("dentist", {
      title: "Dentist",
      time: {
        startsAt: "2026-11-03T09:00:00.000Z",
        endsAt: "2026-11-03T10:00:00.000Z",
      },
    }),
  )
  expect(page(PAGE).columns.flatMap(({ tiles }) => tiles)).toHaveLength(1)
  expect(compute).not.toHaveBeenCalled()
})
