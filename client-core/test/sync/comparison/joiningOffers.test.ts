import { describe, expect, it, vi } from "vitest"
import * as sha256 from "../../../src/classes/sha256"
import { joinEqualEvents } from "../../../src/sync/comparison/events"
import { Plan, readAccount } from "../../../src/sync/comparison/plan"
import type {
  Fields,
  LocalRecord,
  OfferedText,
} from "../../../src/sync/contract"
import {
  getDerivedId,
  getRestoredId,
} from "../../../src/sync/engine/derivedIds"
import { Draft } from "../../../src/sync/engine/draft"
import { getEarlierId, offerOver } from "../../../src/sync/engine/earlierOffers"
import { restoreOffer } from "../../../src/sync/engine/offers"
import { DENTIST, id, NOW, stored } from "../examples/data"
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

describe("the line of an earlier text", () => {
  // A student deleted this part, and closed its line. Under another title it came back and
  // was deleted again. The joining gives the rule another `shift`, then the first text is
  // deleted once more.
  it.each(
    CHOICES.flatMap((choice) =>
      [1, -2, 0].map((shift) => [shift, choice] as const),
    ),
  )(
    "is the only one of it when its series was moved by %i days, after `%s`",
    async (shift, choice) => {
      const cut = { ...SERIES, repeat: { ...RULE, until: "2026-10-27" } }
      const partOf = (event: string, days: number): Fields => ({
        ...SWIM,
        title: "Natation du soir",
        time: on(DAY),
        repeat: { ...RULE, from: DAY, shift: days },
        partOf: {
          event,
          day: new Date(Date.parse(DAY) - days * 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 10),
        },
      })
      const toLine = (fields: Fields) =>
        line("personalEvent", DATE_HERE, fields)
      const [now, again] = [
        toLine(partOf(HERE, shift)),
        toLine(partOf(THERE, 0)),
      ]
      const lines = new Draft({
        records: [],
        queue: [],
        offers: [{ ...now, closed: true }],
      })
      const polo = { ...now, fields: { ...now.fields, title: "Polo" } }
      offerOver(lines, { offers: lines.offers, next: polo, now: NOW })
      expect(lines.offers.filter(({ closed }) => closed)).toHaveLength(1)

      const { after } = await compareWith(
        {
          records: [event(HERE, { ...cut, repeat: { ...cut.repeat, shift } })],
          offers: lines.offers,
        },
        account(50, [stored("personalEvent", THERE, 1, cut)]),
        { choice },
      )
      const draft = new Draft({ ...after, queue: after.queue })
      offerOver(draft, { offers: draft.offers, next: again, now: NOW })
      const { title: _, ...rest } = again.fields
      const poloNow = { ...rest, title: "Polo" }
      const earlier = getEarlierId({ ...again, fields: poloNow })
      expect(
        draft.offers.map(({ record, fields, closed }) => [
          record,
          fields,
          closed,
        ]),
      ).toEqual(
        expect.arrayContaining([
          [DATE_HERE, again.fields, false],
          [earlier, poloNow, false],
        ]),
      )
      expect(draft.offers).toHaveLength(2)

      for (const offer of draft.offers)
        if (offer.fields["title"] !== "Polo")
          restoreOffer({ draft, newId: () => "new" }, offer)
      const days = listDates(draft.records)
        .map(({ startsAt }) => new Date(startsAt).toISOString().slice(0, 10))
        .toSorted()
      expect(days).toEqual(ALL)
    },
  )

  // The student brought "Polo" back before the joining, so only the earlier line is left.
  // The account still has the item under its first text, and it is deleted once more.
  it.each(
    CHOICES.flatMap((choice) =>
      [1, -2, 0].map((shift) => [shift, choice] as const),
    ),
  )(
    "is found by the live item when the series was moved by %i days, after `%s`",
    async (shift, choice) => {
      const cut = { ...SERIES, repeat: { ...RULE, until: "2026-10-27" } }
      const first = new Date(Date.parse(DAY) - shift * 24 * 60 * 60 * 1000)
      const evening = { ...SWIM, title: "Natation du soir", time: on(DAY) }
      const there: Fields = {
        ...evening,
        repeat: { ...RULE, from: DAY },
        partOf: { event: THERE, day: DAY },
      }
      const was = line("personalEvent", DATE_HERE, {
        ...evening,
        repeat: { ...RULE, from: DAY, shift },
        partOf: { event: HERE, day: first.toISOString().slice(0, 10) },
      })
      const earlier = { ...was, record: getEarlierId(was), closed: true }
      const { after } = await compareWith(
        {
          records: [event(HERE, { ...cut, repeat: { ...cut.repeat, shift } })],
          offers: [earlier],
        },
        account(50, [
          stored("personalEvent", THERE, 1, cut),
          stored("personalEvent", DATE_HERE, 2, there),
        ]),
        { choice },
      )
      const record = getEarlierId({ ...was, fields: there })
      expect(after.offers).toEqual([{ ...earlier, record, fields: there }])

      // Deleted again, then under another text: the line of the first one is found.
      const draft = new Draft({ ...after, queue: after.queue })
      const polo = { ...was, fields: { ...there, title: "Polo" } }
      for (const next of [{ ...was, fields: there }, polo])
        offerOver(draft, { offers: draft.offers, next, now: NOW })
      expect(draft.offers.map(({ record: one }) => one).toSorted()).toEqual(
        [DATE_HERE, record].toSorted(),
      )
    },
  )

  // The student brought the earlier text back, and the account has not answered. The line
  // waits for that event, which is found by the id of the line.
  it("stays as it is while its text is on the screen", async () => {
    const repeat = { ...RULE, from: DAY, shift: 1 }
    const partOf = { event: HERE, day: "2026-11-02" }
    const fields = { ...SWIM, title: "Soir", time: on(DAY), repeat, partOf }
    const newer = line("personalEvent", DATE_HERE, { ...fields, title: "Polo" })
    const record = getEarlierId({ ...newer, fields })
    const earlier = { ...newer, record, fields, closed: true, restored: true }
    const cut = { ...SERIES, repeat: { ...RULE, until: "2026-10-27" } }
    const { after } = await compareWith(
      {
        records: [
          event(HERE, { ...cut, repeat: { ...cut.repeat, shift: 1 } }),
          event(getRestoredId(earlier), fields),
        ],
        offers: [newer, earlier],
      },
      account(50, [stored("personalEvent", THERE, 1, cut)]),
    )
    const kept = after.offers.find((one) => one.restored)
    expect(kept).toEqual({
      ...earlier,
      fields: {
        ...fields,
        repeat: { ...repeat, shift: 0 },
        partOf: { event: THERE, day: DAY },
      },
    })
  })

  it.each([0, 1])(
    "preserves logical offer order and persistent task IDs across joinTasks when shift is %i",
    async (shift) => {
      const cut = { ...SERIES, repeat: { ...RULE, until: "2026-10-27" } }
      const dayBefore = new Date(Date.parse(DAY) - shift * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10)
      const evening = { ...SWIM, title: "Natation du soir", time: on(DAY) }
      const fieldsHere: Fields = {
        ...evening,
        repeat: { ...RULE, from: DAY, shift },
        partOf: { event: HERE, day: dayBefore },
      }
      const fieldsThere: Fields = {
        ...evening,
        repeat: { ...RULE, from: DAY, shift: 0 },
        partOf: { event: THERE, day: DAY },
      }
      const firstTask: LocalRecord = {
        kind: "task",
        record: TASK,
        fields: { ...taskOf(DATE_HERE), text: "First task text" },
      }
      const secondTask: LocalRecord = {
        kind: "task",
        record: TASK,
        fields: { ...taskOf(DATE_HERE), text: "Second task text" },
      }

      // offerA belongs to family HERE (renamed by renameOffers; its derived ID
      // changes when shift === 1). offerB has no partOf (unchanged by renameOffers).
      // Both are earlier-text offers of DATE_HERE and appear in order [offerA, offerB].
      const renamedEarlierFields = fieldsHere
      const renamedOffer: OfferedText = {
        ...line("personalEvent", DATE_HERE, renamedEarlierFields, [firstTask]),
        record: getEarlierId({
          kind: "personalEvent",
          record: DATE_HERE,
          fields: renamedEarlierFields,
        }),
      }
      const unchangedEarlierFields: Fields = {
        title: evening.title,
        time: evening.time,
      }
      const unchangedOffer: OfferedText = {
        ...line("personalEvent", DATE_HERE, unchangedEarlierFields, [
          secondTask,
        ]),
        record: getEarlierId({
          kind: "personalEvent",
          record: DATE_HERE,
          fields: unchangedEarlierFields,
        }),
      }

      const expectedRenamedRecord = getEarlierId({
        kind: "personalEvent",
        record: DATE_HERE,
        fields: fieldsThere,
      })

      // First verify order preservation directly inside Plan after joinEqualEvents
      // (both when the derived record ID stays the same and when it changes).
      let nextId = 0
      const plan = new Plan(
        {
          revision: 1,
          memory: null,
          records: [
            event(HERE, { ...cut, repeat: { ...cut.repeat, shift } }),
            event(DATE_HERE, { ...fieldsHere, description: "Extra" }),
          ],
          queue: [],
          offers: [renamedOffer, unchangedOffer],
          setAside: null,
          download: null,
        },
        [],
        0,
        () => `id-${++nextId}`,
      )
      joinEqualEvents(
        plan,
        readAccount([
          { kind: "personalEvent", record: THERE, version: 1, fields: cut },
        ]),
      )
      expect(plan.offers.map(({ record }) => record)).toEqual([
        expectedRenamedRecord,
        unchangedOffer.record,
      ])

      // Now delete DATE_HERE in the account so applyDeletions -> offerOver -> joinTasks
      // merges both earlier-text offers in offer order: the later offer (unchangedOffer)
      // must retain the original persistent task ID TASK, while the earlier offer's task
      // text gets the derived earlier ID.
      const deletedJoin = await compareWith(
        {
          records: [
            event(HERE, { ...cut, repeat: { ...cut.repeat, shift } }),
            event(DATE_HERE, { ...fieldsHere, description: "Extra" }),
          ],
          offers: [renamedOffer, unchangedOffer],
        },
        account(50, [
          stored("personalEvent", THERE, 1, cut),
          {
            kind: "personalEvent",
            record: DATE_HERE,
            version: 2,
            deleted: true,
            discarded: { ...fieldsThere, description: "Extra" },
          },
        ]),
      )

      const merged = deletedJoin.after.offers.find(
        ({ kind, record }) => kind === "personalEvent" && record === DATE_HERE,
      )
      expect(merged).toBeDefined()
      expect(
        merged?.tasks.map(({ record, fields }) => ({
          record,
          text: fields["text"],
        })),
      ).toEqual([
        { record: TASK, text: "Second task text" },
        { record: getEarlierId(firstTask), text: "First task text" },
      ])
    },
  )

  it("scales linearly without hashing for partOf-only changedDate offers", async () => {
    const count = 500
    const cut = { ...SERIES, repeat: { ...RULE, until: "2026-10-27" } }
    const startMs = Date.parse("2026-11-01T00:00:00.000Z")
    const dayString = (offset: number) =>
      new Date(startMs + offset * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10)

    const changedDateOffers: OfferedText[] = Array.from(
      { length: count },
      (_, index) => {
        const day = dayString(index)
        const record = getDerivedId("changedDate", HERE, day)
        return line("personalEvent", record, dateOf(HERE, day))
      },
    )

    const hashSpy = vi.spyOn(sha256, "sha256Hex")
    try {
      const { after } = await compareWith(
        {
          records: [
            event(HERE, { ...cut, repeat: { ...cut.repeat, shift: 1 } }),
          ],
          offers: changedDateOffers,
        },
        account(50, [stored("personalEvent", THERE, 1, cut)]),
      )

      const earlierHashes = hashSpy.mock.calls.filter(([input]) =>
        input.startsWith("timecalendar-sync\nearlier\n"),
      )
      expect(earlierHashes).toHaveLength(0)
      expect(after.offers).toHaveLength(count)
      expect(after.offers.map(({ record }) => record)).toEqual(
        changedDateOffers.map(({ record }) => record),
      )
      expect(after.offers[0]?.fields["partOf"]).toEqual({
        event: THERE,
        day: dayString(1),
      })
      expect(after.offers[count - 1]?.fields["partOf"]).toEqual({
        event: THERE,
        day: dayString(count),
      })
    } finally {
      hashSpy.mockRestore()
    }
  })
})
