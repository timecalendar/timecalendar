/** @jest-environment ./jest/node-environment.js */

import {
  type AskedQuestion,
  dateFormValuesOf,
  type EventFormValues,
  findShown,
  openOf,
  planSeriesEdit,
  seenOf,
  type SeriesContent,
  type SeriesEvent,
  type SeriesQuestion,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
import {
  calendarOf,
  clock,
  createIds,
  detailsOf,
  receiveAll,
  type Row,
  textOf,
} from "@timecalendar/client-core/test/seriesEdits"
import { createRandom } from "@timecalendar/client-core/test/sync/simulator/script"

import { db } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { readContent, storeContent } from "@/test-support/series-content"

import { ofSeenDate, studentClock } from "./dates"
import { askSeries, editSeries, holdDate } from "./series-edits"

// Edits of a family at random, some while another edit comes under the question. Each one is
// compared with what the shared rules say of the same rows.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const FAMILIES = Number(process.env.RANDOM_FAMILIES ?? 40)
const FIRST = Number(process.env.RANDOM_FIRST ?? 1)
const EDITS = 8
const ZONE = "Europe/Paris"

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const RANGE = { from: new Date("2026-01-01"), to: new Date("2027-12-31") }

type Random = ReturnType<typeof createRandom>

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})

const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10)

/** From one to a dozen dates, over the change of hour of October. */
function drawFamily(random: Random): SeriesContent {
  const from = dayAfter("2026-10-05", random.upTo(20))
  const startsAt = new Date(`${from}T${random.pick(["16:30", "21:00"])}:00Z`)
  const unit = random.pick(["day", "week", "week", "month"] as const)
  const length = { day: 12, week: 70, month: 300 }[unit]
  const event: SeriesEvent = {
    id: crypto.randomUUID(),
    title: "Basket",
    color: "#E91E63",
    time: { startsAt, endsAt: new Date(startsAt.getTime() + 2.5 * HOUR_MS) },
    location: "Gymnase",
    description: null,
    exam: null,
    repeat: {
      from,
      shift: 0,
      every: 1,
      unit,
      weekdays: null,
      until: random.isTrue(0.8) ? dayAfter(from, random.upTo(length)) : null,
      zone: ZONE,
    },
    partOf: null,
  }
  const task = {
    id: crypto.randomUUID(),
    owner: { personalEvent: event.id },
    text: "Chaussures",
    done: false,
    position: "V",
  }
  return { events: [event], marks: [], tasks: random.isTrue() ? [task] : [] }
}

let count = 0

/** What the student does to one date of the screen. */
function drawRequest(random: Random, { date }: Row): SeriesRequest {
  const seen = seenOf(date)
  if (random.isTrue(0.35)) return { ...seen, edit: { do: "delete" } }
  const opened = dateFormValuesOf(date)
  const saved: EventFormValues = { ...opened }
  count += 1
  if (random.isTrue(0.6)) saved.title = `Title ${count}`
  if (random.isTrue(0.2)) saved.location = `Place ${count}`
  if (random.isTrue(0.4)) {
    const days = random.upTo(9) - 4
    const hours = random.pick([-2, 0, 0, 1])
    const moved = days * DAY_MS + hours * HOUR_MS
    saved.startsAt = new Date(opened.startsAt.getTime() + moved)
    saved.endsAt = new Date(opened.endsAt.getTime() + moved)
  }
  return { ...seen, edit: { do: "change", form: { opened, saved } } }
}

const rowsOf = (content: SeriesContent) => calendarOf(content, RANGE)
const linesOf = (content: SeriesContent) =>
  rowsOf(content).map(textOf).toSorted()
const wholeOf = (content: SeriesContent) =>
  rowsOf(content).map(detailsOf).toSorted()

const pickAnswer = (random: Random, question: SeriesQuestion) =>
  question.ask === "choose"
    ? random.pick(question.answers).answer
    : question.answer

/** The names that dates show under, when one shows twice. */
function twiceIn(content: SeriesContent): string[] {
  const names = rowsOf(content).flatMap(({ date: { event, day } }) => {
    const partOf = event.partOf as { event: string; day: string } | null
    if (event.repeat) return [`${partOf?.event ?? event.id} ${day}`]
    return partOf ? [`${partOf.event} ${partOf.day}`] : []
  })
  return names.filter((name, rank) => names.indexOf(name) !== rank)
}

function play(seed: number) {
  const random = createRandom(seed)
  clearAppDatabase(database)
  storeContent(drawFamily(random))
  const seen = { saved: 0, changed: 0, held: 0 }

  const pickRow = () => {
    const rows = rowsOf(readContent())
    return rows.length > 0 ? random.pick(rows) : null
  }

  /** The rules, on the rows of the moment, say what must be there afterwards. */
  const answer = (request: SeriesRequest, asked: AskedQuestion) => {
    const { question } = asked
    const picked = pickAnswer(random, question)
    const before = readContent()
    const result = editSeries(request, asked, picked, ZONE)
    const after = readContent()
    if (result.status !== "saved") {
      seen.changed += 1
      expect(after).toEqual(before)
      return
    }
    seen.saved += 1
    // Where the date of the screen is now: at other hours, or on an event of its own.
    const date = findShown(before, request, studentClock(ZONE))
    const plan =
      date &&
      planSeriesEdit({
        open: openOf(date),
        edit: request.edit,
        content: before,
        clock,
        question,
        answer: picked,
        ids: createIds(),
      })
    expect(plan).not.toBeNull()
    expect(linesOf(after)).toEqual(
      linesOf(receiveAll(before, plan?.writes ?? [])),
    )
  }

  const edit = (meanwhile?: () => void) => {
    const row = pickRow()
    if (!row) return
    const request = drawRequest(random, row)
    const first = askSeries(request, ZONE)
    if (first.status !== "asked") return
    meanwhile?.()
    answer(request, first.asked)
  }

  /** A date gets an event of its own, for a task: nothing of it shows. */
  const hold = () => {
    const row = pickRow()
    if (!row) return
    const { startsAt } = row.date
    const before = wholeOf(readContent())
    const date = { ...ofSeenDate(seenOf(row.date)), zone: ZONE }
    const own = db.transaction((tx) => holdDate(tx, date))
    const after = readContent()
    expect(wholeOf(after)).toEqual(before)
    const held = rowsOf(after).find((one) => one.date.event.id === own)
    expect(held?.date.startsAt).toEqual(startsAt)
    expect(held?.date.event.repeat).toBeNull()
    seen.held += 1
  }

  for (let step = 0; step < EDITS; step += 1) {
    const kind = random.upTo(7)
    if (kind <= 3) edit()
    else if (kind <= 5) edit(() => edit())
    else hold()
    expect(twiceIn(readContent())).toEqual([])
  }
  return seen
}

it("loses no date of a family, and shows none twice", () => {
  const total: Record<string, number> = {}
  for (let seed = FIRST; seed < FIRST + FAMILIES; seed += 1) {
    let seen
    try {
      seen = play(seed)
    } catch (error) {
      throw new Error(`Family ${seed}`, { cause: error })
    }
    for (const [name, times] of Object.entries(seen))
      total[name] = (total[name] ?? 0) + times
  }
  // Each kind of moment really came.
  for (const times of Object.values(total)) expect(times).toBeGreaterThan(0)
})
