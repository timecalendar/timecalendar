import { expect, it } from "vitest"
import type { Fields, LocalRecord } from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import { id, NOW, stored } from "../examples/data"
import { account, BEFORE, compareWith, item, memory } from "./helpers"

// What "Compare" says of a date that both sides do not show in the same way: what each
// side did of it before the joining, its day, and the title that it had on the calendar.

const [HERE, THERE] = [id("e", 1), id("e", 2)]
const [LATER, MOVED] = [id("e", 3), id("e", 4)]
const DAY = "2026-10-29"
const RULE = {
  from: "2026-10-15",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const on = (day: string) => ({
  startsAt: `${day}T16:30:00.000Z`,
  endsAt: `${day}T18:00:00.000Z`,
})
const series = (record: string, fields: Fields = {}) =>
  item("personalEvent", record, {
    title: "Basket",
    time: on(RULE.from),
    color: "#E91E63",
    repeat: RULE,
    partOf: null,
    ...fields,
  })
const mark = (family: string, hidden: boolean) =>
  item("dateMark", getDerivedId("dateMark", family, DAY), {
    date: { event: family, day: DAY },
    hidden,
  })
/** The date of Thursday, on Friday. */
const moved = (family: string) =>
  series(MOVED, {
    time: on("2026-10-30"),
    repeat: null,
    partOf: { event: family, day: DAY },
  })
/** From 22 October on, the series has another title. */
const later = (family: string, repeat: Fields = {}) =>
  series(LATER, {
    title: "Handball",
    time: on("2026-10-22"),
    repeat: { ...RULE, from: "2026-10-22", ...repeat },
    partOf: { event: family, day: "2026-10-22" },
  })

type Items = readonly LocalRecord[]
const accountWith = (items: Items) =>
  account(
    50,
    items.map(({ kind, record, fields }, rank) =>
      stored(kind, record, rank + 1, fields),
    ),
  )
const join = async (here: Items, there: Items) => {
  const { result } = await compareWith(
    {
      records: here,
      // Then the values are said before the answer too.
      setAside: { savedAt: NOW, records: [series(id("e", 9))] },
    },
    accountWith(there),
  )
  expect(result.sheet?.notKept ?? []).toEqual(result.differences)
  return result.differences
    .filter(({ kind }) => kind === "dateMark")
    .map(({ name, date }) => ({ name, ...date }))
}

// Paris left summer time on 25 October.
const startsAt = "2026-10-29T17:30:00.000Z"
const BASKET = { name: "Basket", startsAt }

it.each<[string, Items, Items, object]>([
  [
    "a date that is back here and was moved in the account",
    [series(HERE), mark(HERE, false)],
    [series(HERE), mark(HERE, true), moved(HERE)],
    { question: "changed", onDevice: "shown", inAccount: "changed" },
  ],
  [
    "one that was moved here, in a series typed on both sides",
    [series(HERE), mark(HERE, true), moved(HERE)],
    [series(THERE), mark(THERE, false)],
    { question: "changed", onDevice: "changed", inAccount: "shown" },
  ],
  [
    "one that was moved here and deleted in the account",
    [series(HERE), mark(HERE, false), moved(HERE)],
    [series(THERE), mark(THERE, true)],
    { question: null, onDevice: "changed", inAccount: "removed" },
  ],
  [
    "one that was deleted here and moved in the account",
    [series(HERE), mark(HERE, true)],
    [series(THERE), mark(THERE, false), moved(THERE)],
    { question: null, onDevice: "removed", inAccount: "changed" },
  ],
  [
    "one that was deleted here only",
    [series(HERE), mark(HERE, true)],
    [series(THERE), mark(THERE, false)],
    { question: "removed", onDevice: "removed", inAccount: "shown" },
  ],
])("says what each side did of %s", async (_, here, there, states) => {
  expect(await join(here, there)).toEqual([{ ...BASKET, ...states }])
})

it("still says a date that is an event of its own on both sides", async () => {
  expect(
    await join(
      [series(HERE), mark(HERE, true), moved(HERE)],
      [series(HERE), mark(HERE, false), moved(HERE)],
    ),
  ).toEqual([
    {
      ...BASKET,
      question: "changed",
      onDevice: "changed",
      inAccount: "changed",
    },
  ])
})

it.each<[string, Items, object]>([
  [
    "of the part that covers it",
    [series(HERE), later(HERE)],
    { name: "Handball", startsAt },
  ],
  [
    "of none when this version cannot read that part",
    [series(HERE), later(HERE, { unit: "ofALaterVersion" })],
    { name: null, startsAt: null },
  ],
  ["of none when the series is gone", [], { name: null, startsAt: null }],
  [
    "of none when it is blank",
    [series(HERE, { title: " " })],
    { name: null, startsAt },
  ],
])("has the title %s", async (_, events, expected) => {
  expect(
    await join([...events, mark(HERE, true)], [...events, mark(HERE, false)]),
  ).toEqual([
    {
      ...expected,
      question: "removed",
      onDevice: "removed",
      inAccount: "shown",
    },
  ])
})

/** From 22 October on, each Friday. */
const onFridays = (family: string, title: string) =>
  series(LATER, {
    title,
    time: on("2026-10-23"),
    repeat: { ...RULE, from: "2026-10-23", shift: 1 },
    partOf: { event: family, day: "2026-10-22" },
  })

it.each<[string, Items, object]>([
  [
    "of another title and another day here",
    [series(HERE), onFridays(HERE, "Handball")],
    { name: null, startsAt: null },
  ],
  [
    "of another day here",
    [series(HERE), onFridays(HERE, "Basket")],
    { name: null, startsAt: null },
  ],
  [
    "of another title here",
    [series(HERE), later(HERE)],
    { name: null, startsAt: null },
  ],
  [
    "at another hour here, on the same day",
    [
      series(HERE),
      series(LATER, {
        time: {
          startsAt: "2026-10-22T17:00:00.000Z",
          endsAt: "2026-10-22T18:00:00.000Z",
        },
        repeat: { ...RULE, from: "2026-10-22" },
        partOf: { event: HERE, day: "2026-10-22" },
      }),
    ],
    { name: "Basket", startsAt: "2026-10-29T18:00:00.000Z" },
  ],
])("says of a date %s what each side did", async (_, events, expected) => {
  // The same series was typed on both sides, and only the account deleted the date.
  expect(
    await join(
      [...events, mark(HERE, false)],
      [series(THERE), mark(THERE, true)],
    ),
  ).toEqual([
    {
      ...expected,
      question: "removed",
      onDevice: "shown",
      inAccount: "removed",
    },
  ])
})

it("reads the date before the account deletes its event", async () => {
  // The account came back from an old copy, and nobody knows since when.
  const { records, ...state } = accountWith([series(HERE), mark(HERE, true)])
  const { result } = await compareWith(
    {
      records: [series(HERE), mark(HERE, false), moved(HERE)],
      memory: memory({ epoch: BEFORE }),
    },
    {
      ...state,
      records: [
        ...records,
        {
          kind: "personalEvent",
          record: MOVED,
          version: 40,
          deleted: true,
          discarded: moved(HERE).fields,
        },
      ],
    },
  )
  expect(result.differences).toMatchObject([
    {
      kind: "dateMark",
      name: "Basket",
      date: { startsAt, onDevice: "changed", inAccount: "removed" },
    },
  ])
})
