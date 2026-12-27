/** @jest-environment ./jest/node-environment.js */

import {
  dateFormValuesOf,
  type EventFormValues,
  seenOf,
  type SeriesEdit,
} from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"

import { syncStorage } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  ask,
  deletion,
  linesShown,
  shownDates,
  ZONE,
} from "@/test-support/series-requests"
import { applyToPhone, signIn } from "@/test-support/sync-memory"
import { saveEvents } from "@/test-support/task-database"
import { BASKET, BASKET_RULE, replaces } from "@/test-support/weekly-series"

import type { PersonalEventRow } from "./dates"
import {
  readPersonalEventRowsInRange,
  selectPersonalEventRow,
} from "./repository"
import { editSeries } from "./series-edits"

// Another device chose "Never" on the first date, and this one had made an event of its own
// of that date, "Match". Both show here. The event that "Never" kept has no rule and names
// no series: only "Match" says that the two are of one date.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const FIRST = "2026-10-15"
const RULE = { ...BASKET_RULE, until: "2026-11-05" }
const KEPT: PersonalEventRow = { ...BASKET, repeat: null }
const MATCH: PersonalEventRow = {
  ...KEPT,
  uid: "match",
  title: "Match",
  partOf: replaces(FIRST),
}
const on = (row: PersonalEventRow, day: string): PersonalEventRow => ({
  ...row,
  startsAt: `${day}T16:30:00.000Z`,
  endsAt: `${day}T18:00:00.000Z`,
})

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date("2026-10-12T08:00:00Z") })
  clearAppDatabase(database)
  await signIn()
})
afterEach(() => void jest.useRealTimers())

/** What the account sent: the mark hides the first date in the series. */
async function receive(...rows: PersonalEventRow[]) {
  saveEvents({ rows, marks: [] })
  const date = { event: BASKET.uid, day: FIRST }
  await applyToPhone({
    do: "put",
    kind: "dateMark",
    record: getDerivedId("dateMark", date.event, date.day),
    fields: { date, hidden: true },
  })
}

function edit(title: string, editOf: (opened: EventFormValues) => SeriesEdit) {
  const shown = shownDates().find(({ date }) => date.event.title === title)
  if (!shown) throw new Error(`${title} does not show`)
  const opened = dateFormValuesOf(shown.date)
  const request = { ...seenOf(shown.date), edit: editOf(opened) }
  const { status } = editSeries(request, ask(request), "this", ZONE)
  expect(status).toBe("saved")
}

/** The other device takes "Never" back. It has not received the deletion. */
const repeatElsewhere = () =>
  applyToPhone({
    do: "put",
    kind: "personalEvent",
    record: BASKET.uid,
    fields: { repeat: RULE },
  })

const weekly = (opened: EventFormValues): SeriesEdit => ({
  do: "change",
  form: { opened, saved: opened, zone: ZONE },
  repeat: { unit: "week", until: "2026-11-05", zone: ZONE },
})

const PLACES: [string, PersonalEventRow, PersonalEventRow][] = [
  ["both on their day", KEPT, MATCH],
  ["Match moved two days", KEPT, on(MATCH, "2026-10-17")],
  ["both a day later", on(KEPT, "2026-10-16"), on(MATCH, "2026-10-16")],
  ["an id stored with blanks", { ...KEPT, uid: " basket " }, MATCH],
]

describe("Match is deleted beside the event that Never kept", () => {
  it.each(PLACES)(
    "and its day is there once the series is back: %s",
    async (_, kept, match) => {
      await receive(kept, match)
      edit("Match", deletion)
      const start = kept.startsAt.slice(5, 10)
      expect(linesShown()).toEqual([`${start} Basketball`])
      await repeatElsewhere()
      expect(linesShown()).toHaveLength(4)
    },
  )

  it("and that event repeats again on this phone from the same day", async () => {
    await receive(KEPT, MATCH)
    edit("Match", deletion)
    edit("Basketball", weekly)
    expect(linesShown()).toEqual([
      "10-15 Basketball",
      "10-22 Basketball",
      "10-29 Basketball",
      "11-05 Basketball",
    ])
  })

  it("and a date with nothing beside it stays deleted", async () => {
    await receive({ ...BASKET, repeat: JSON.stringify(RULE) }, MATCH)
    edit("Match", deletion)
    expect(linesShown()).toEqual([
      "10-22 Basketball",
      "10-29 Basketball",
      "11-05 Basketball",
    ])
  })
})

it("a deleted date that two parts give is hidden with the time of the deletion", async () => {
  const series = { ...BASKET, repeat: JSON.stringify(RULE) }
  const judo = {
    ...series,
    uid: "judo",
    title: "Judo",
    partOf: replaces(FIRST),
  }
  await receive(series, judo, MATCH)
  edit("Match", deletion)
  expect(linesShown().filter((line) => line.startsWith("10-15"))).toEqual([])
  const { queue, records } = await syncStorage.read("all")
  expect(queue.filter(({ kind }) => kind === "dateMark")).toEqual([
    expect.objectContaining({
      action: "set",
      fields: ["hidden"],
      at: "2026-10-12T08:00:00.000Z",
    }),
  ])
  expect(records.find(({ kind }) => kind === "dateMark")?.fields).toMatchObject(
    { hidden: true },
  )
})

describe("the event that Never kept", () => {
  it("shows on its own day alone, in a calendar that shows Match", async () => {
    await receive(KEPT, on(MATCH, "2026-10-29"))
    const rows = readPersonalEventRowsInRange({
      from: new Date("2026-10-26"),
      to: new Date("2026-11-02"),
    })
    expect(rows.map(({ title }) => title)).toEqual(["Match"])
  })

  it("is found with the small index of the changed dates", () => {
    const { sql, params } = selectPersonalEventRow("match").toSQL()
    const plan = database.sqlite
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all(...(params as string[])) as { detail: string }[]
    const steps = plan.map(({ detail }) => detail)
    // The id of an older version can have blanks: the table is read once, and only once.
    expect(
      steps.filter((step) => step === "SCAN personal_events"),
    ).toHaveLength(1)
    expect(steps.filter((step) => step.includes("part_of_idx"))).toHaveLength(2)
  })
})
