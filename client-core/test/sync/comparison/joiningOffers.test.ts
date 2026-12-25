import { describe, expect, it } from "vitest"
import type {
  Fields,
  LocalRecord,
  OfferedText,
} from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { Draft } from "../../../src/sync/engine/draft"
import { restoreOffer } from "../../../src/sync/engine/offers"
import { DENTIST, id, stored } from "../examples/data"
import { account, compareWith, find, item } from "./helpers"
import { listDates } from "./seriesPairs"

// A line waits for the student through a joining, whatever they answer. What it gives
// back must then belong to the events of the account.

const [HERE, THERE] = [id("e", 1), id("e", 2)]
const [DATE_HERE, DATE_THERE] = [id("e", 5), id("e", 6)]
const RULE = {
  from: "2026-10-20",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: "2026-11-10",
  zone: "Europe/Paris",
}
const DAY = "2026-11-03"
const on = (day: string) => ({
  startsAt: `${day}T15:00:00.000Z`,
  endsAt: `${day}T15:45:00.000Z`,
})
const SWIM = { ...DENTIST, title: "Natation", time: on("2026-10-20") }
const SERIES = { ...SWIM, repeat: RULE }
/** The changed date of DAY. */
const dateOf = (family: string, day = DAY) => ({
  ...SWIM,
  time: on(DAY),
  location: "Bassin nord",
  repeat: null,
  partOf: { event: family, day },
})

const event = (record: string, fields: Fields) =>
  item("personalEvent", record, fields)
const line = (
  kind: string,
  record: string,
  fields: Fields,
  tasks: readonly LocalRecord[] = [],
): OfferedText => ({
  kind,
  record,
  fields,
  tasks,
  deletedHere: true,
  offeredAt: "2026-03-10T08:00:00.000Z",
  closed: false,
  restored: false,
})
const TASK = id("a", 1)
const taskOf = (personalEvent: string) => ({
  owner: { personalEvent },
  text: "Bonnet",
  done: false,
  position: "a0",
})

const CHOICES = ["add", "doNotAdd"] as const
/** The device joins, then the student brings the line back. */
async function joinAndRestore(
  choice: (typeof CHOICES)[number],
  here: readonly LocalRecord[],
  there: readonly LocalRecord[],
  offer: OfferedText,
) {
  const { after } = await compareWith(
    { records: here, offers: [offer] },
    account(
      50,
      there.map(({ kind, record, fields }, rank) =>
        stored(kind, record, rank + 1, fields),
      ),
    ),
    { choice },
  )
  // What was declined stays here, and nothing of it waits to be sent.
  if (choice === "doNotAdd") {
    expect(after.queue).toEqual([])
    expect(after.records).toHaveLength(there.length)
  }
  const [present] = after.offers
  if (!present) throw new Error("The line is gone")
  const draft = new Draft({
    records: after.records,
    queue: after.queue,
    offers: after.offers,
  })
  restoreOffer({ draft, newId: () => "new" }, present)
  const back = find(draft.records, {
    kind: offer.kind,
    record: getRestoredId(offer),
  })
  const days = listDates(draft.records)
    .map(({ startsAt }) => new Date(startsAt).toISOString().slice(0, 10))
    .toSorted()
  return { offers: after.offers, back, days }
}
const ALL = ["2026-10-20", "2026-10-27", DAY, "2026-11-10"]

describe.each(CHOICES)("a line, after `%s`", (choice) => {
  it.each([
    [
      "an ordinary event",
      [event(HERE, SWIM)],
      [event(THERE, SWIM)],
      HERE,
      THERE,
    ],
    ["a series", [event(HERE, SERIES)], [event(THERE, SERIES)], HERE, THERE],
    [
      "a changed date",
      [event(HERE, SERIES), event(DATE_HERE, dateOf(HERE))],
      [event(THERE, SERIES), event(DATE_THERE, dateOf(THERE))],
      DATE_HERE,
      DATE_THERE,
    ],
    [
      "an event that came back",
      [event(getRestoredId({ kind: "personalEvent", record: HERE }), SWIM)],
      [event(THERE, SWIM)],
      HERE,
      THERE,
    ],
  ])("gives a task back to %s that met", async (_, here, there, was, is) => {
    const offer = line("task", TASK, taskOf(was))
    const { offers, back } = await joinAndRestore(choice, here, there, offer)
    expect(offers).toEqual([{ ...offer, fields: taskOf(is) }])
    expect(back?.fields).toEqual(taskOf(is))
  })

  it("leaves the task of an event that did not meet", async () => {
    const offer = line("task", TASK, taskOf(HERE))
    const { offers } = await joinAndRestore(
      choice,
      [event(HERE, SWIM), event(DATE_HERE, { ...SWIM, title: "Piscine" })],
      [event(THERE, { ...SWIM, title: "Piscine" })],
      offer,
    )
    expect(offers).toEqual([offer])
  })

  it.each([
    ["of the same day", RULE, DAY, DAY],
    // Typed a day before, then moved: its dates have the names of the days before.
    ["that has another name", { ...RULE, shift: 1 }, "2026-11-02", DAY],
  ])("puts a changed date %s back in its place", async (_, repeat, was, is) => {
    const { offers, days } = await joinAndRestore(
      choice,
      [event(HERE, { ...SERIES, repeat })],
      [event(THERE, SERIES)],
      line("personalEvent", DATE_HERE, dateOf(HERE, was)),
    )
    expect(offers[0]?.fields).toEqual(dateOf(THERE, is))
    expect(days).toEqual(ALL)
  })

  // The student cut it in two and deleted the first half: the account has the second one.
  it("gives back the first half of a series, that ends where the other starts", async () => {
    const later = { ...SWIM, time: on(DAY), repeat: { ...RULE, from: DAY } }
    const { days } = await joinAndRestore(
      choice,
      [event(DATE_HERE, { ...later, partOf: { event: HERE, day: DAY } })],
      [event(THERE, later)],
      line("personalEvent", HERE, SERIES),
    )
    expect(days).toEqual(ALL)
  })
})
