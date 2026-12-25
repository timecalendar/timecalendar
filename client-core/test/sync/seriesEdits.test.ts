import { describe, expect, it } from "vitest"
import {
  type DateMark,
  datesBetween,
  intlClock,
  planSeriesEdit,
  questionOfSeriesEdit,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesEvent,
  type SeriesIds,
  type SeriesTask,
  type SeriesWrite,
} from "../../src/events"
import type {
  AnyChange,
  AnyRecord,
  Change,
  Edit,
  Fields,
  LocalRecord,
  QueueEdit,
} from "../../src/sync/contract"
import { getDerivedId, queueEdit } from "../../src/sync/engine"
import {
  account,
  BEFORE,
  compareWith,
  type Device,
  downloadOf,
  item,
  memory,
  row,
} from "./comparison/helpers"
import type { StoredRecord } from "./examples"
import {
  ACCOUNT,
  AT,
  EPOCH,
  EVENT,
  EVENT_TASK,
  id,
  MEANWHILE,
  MONDAY,
  NOW,
  request,
  stored,
  VITALE,
} from "./examples/data"
import {
  exchange,
  ServerCalendars,
  type StoredAccount,
} from "./simulator/server"

// What `planSeriesEdit` writes, with the rules of the account: two devices that change
// the same series before they sync, and a device that joins or meets a restore.

const kind = "personalEvent"
const RULE = {
  from: "2026-10-08",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: "2026-10-29",
  zone: "Europe/Paris",
}
/** Thursdays at 18:30 in Paris. */
const PRACTICE = {
  title: "Basket",
  color: "#E91E63",
  time: { startsAt: "2026-10-08T16:30:00Z", endsAt: "2026-10-08T18:00:00Z" },
  location: "Gymnase",
  description: null,
  exam: null,
  repeat: RULE,
  partOf: null,
} satisfies Fields
const OCTOBER_22 = { event: EVENT, day: "2026-10-22" }
const CHANGED = getDerivedId("changedDate", EVENT, OCTOBER_22.day)

const createIds = (letter: string): SeriesIds => {
  let count = 0
  return {
    dateMark: ({ event, day }) => getDerivedId("dateMark", event, day),
    changedDate: ({ event, day }) => getDerivedId("changedDate", event, day),
    newId: () => id(letter, (count += 1)),
  }
}

/** What a device reads from the records. */
function contentOf(
  records: readonly (LocalRecord | AnyRecord)[],
): SeriesContent {
  const of = <T>(name: string) =>
    records.flatMap((one) =>
      one.kind === name && one.fields
        ? [{ id: one.record, ...one.fields } as T]
        : [],
    )
  return {
    events: of<SeriesEvent & { time: Record<string, string> }>(kind).map(
      (event) => ({
        ...event,
        time: {
          startsAt: new Date(event.time["startsAt"] ?? ""),
          endsAt: new Date(event.time["endsAt"] ?? ""),
        },
      }),
    ),
    marks: of<DateMark>("dateMark"),
    tasks: of<SeriesTask>("task"),
  }
}

/** The month, day, hour in Paris, title and place of each date. */
const calendarOf = (records: readonly (LocalRecord | AnyRecord)[]) =>
  datesBetween(
    contentOf(records),
    { from: new Date("2026-10-01"), to: new Date("2026-12-15") },
    intlClock,
  ).map(({ event, startsAt }) => {
    const shown = startsAt.toLocaleString("sv-SE", { timeZone: "Europe/Paris" })
    return `${shown.slice(5, 16)} ${event.title}, ${event.location}`
  })

const edited = (
  content: SeriesContent,
  open: { event: string; day: string | null },
  edit: SeriesEdit,
  answer: SeriesAnswer,
  letter = "b",
): SeriesWrite[] => {
  const input = { content, open, edit, clock: intlClock }
  const question = questionOfSeriesEdit(input)
  const ids = createIds(letter)
  const plan = question && planSeriesEdit({ ...input, question, answer, ids })
  if (!plan) throw new Error("Nothing was written")
  return plan.writes
}

const plain = (fields: object): Fields =>
  JSON.parse(JSON.stringify(fields)) as Fields

/** An edit of one device, which had seen the account as it was set up. */
type Sent = { writes: SeriesWrite[]; letter: string; at: string }

/** The account once it received each edit in turn, one change in each request. */
function receiveInTurn(records: LocalRecord[], edits: Sent[]): AnyRecord[] {
  const present: StoredAccount = {
    id: ACCOUNT,
    epoch: EPOCH,
    version: 0,
    restores: [],
    records: new Map(),
    known: new Map(),
  }
  const send = (changes: AnyChange[]) => {
    const { results, records: all } = exchange(
      present,
      new ServerCalendars(),
      request(0, changes as Change[]),
      { now: Date.parse(NOW), newEpoch: () => EPOCH },
    )
    for (const { status } of results)
      if (status === "refused") throw new Error("The account refused an edit")
    return [...all]
  }
  send(
    records.map((one, rank) => ({
      id: id("a", 100 + rank),
      kind: one.kind,
      record: one.record,
      at: MONDAY,
      seen: 0,
      set: one.fields ?? {},
    })),
  )
  const seen = present.version
  for (const { writes, letter, at } of edits)
    writes.forEach((write, rank) => {
      const { kind: name, record } = write
      const head = { id: id(letter, 100 + rank), kind: name, record, seen }
      const isRepair = "by" in write && write.by === "repair"
      send([
        write.do === "delete"
          ? { ...head, at, delete: true }
          : { ...head, at: isRepair ? null : at, set: plain(write.fields) },
      ])
    })
  return send([])
}

const inBothOrders = <T>(a: T, b: T) => [
  { name: "one way", edits: [a, b] },
  { name: "the other way", edits: [b, a] },
]

describe("two devices that change a series before they sync", () => {
  const series = item(kind, EVENT, PRACTICE)
  const content = contentOf([series])
  const thursday = new Date("2026-10-15T16:30:00Z")
  const friday = new Date("2026-10-16T16:30:00Z")
  const until = (start: Date) => ({
    startsAt: start,
    endsAt: new Date(start.getTime() + 90 * 60_000),
  })
  const open = { event: EVENT, day: "2026-10-15" }
  const moved = {
    letter: "b",
    at: AT,
    writes: edited(
      content,
      open,
      {
        do: "change",
        time: { before: until(thursday), after: until(friday) },
      },
      "all",
    ),
  }
  const hidden = {
    letter: "c",
    at: MEANWHILE,
    writes: edited(
      content,
      { event: EVENT, day: OCTOBER_22.day },
      { do: "delete" },
      "this",
    ),
  }

  it.each(inBothOrders(moved, hidden))(
    "keeps a removed date removed on its new day: $name",
    ({ edits }) => {
      expect(calendarOf(receiveInTurn([series], edits))).toEqual([
        "10-09 18:30 Basket, Gymnase",
        "10-16 18:30 Basket, Gymnase",
        "10-30 18:30 Basket, Gymnase",
      ])
    },
  )

  describe("with a date that holds only a task", () => {
    const withTask = [
      series,
      item(kind, CHANGED, {
        ...PRACTICE,
        time: {
          startsAt: "2026-10-22T16:30:00Z",
          endsAt: "2026-10-22T18:00:00Z",
        },
        repeat: null,
        partOf: OCTOBER_22,
      }),
      item("task", EVENT_TASK, {
        ...VITALE,
        owner: { personalEvent: CHANGED },
      }),
    ]
    const both = contentOf(withTask)
    const forAll = {
      letter: "b",
      // Typed after the place of the other device, which still wins.
      at: MEANWHILE,
      writes: edited(
        both,
        open,
        { do: "change", texts: { location: "Salle B" } },
        "all",
      ),
    }
    const forOne = {
      letter: "c",
      at: AT,
      writes: edited(
        both,
        { event: CHANGED, day: OCTOBER_22.day },
        { do: "change", texts: { location: "Stade" } },
        "this",
      ),
    }

    it("gives it the new place of all", () => {
      expect(calendarOf(receiveInTurn(withTask, [forAll]))).toEqual([
        "10-08 18:30 Basket, Salle B",
        "10-15 18:30 Basket, Salle B",
        "10-22 18:30 Basket, Salle B",
        "10-29 18:30 Basket, Salle B",
      ])
    })

    const forFollowing = {
      letter: "b",
      at: AT,
      writes: edited(both, open, { do: "delete" }, "following"),
    }

    it.each(inBothOrders(forFollowing, { ...forOne, at: MEANWHILE }))(
      "deletes it with the following ones, whatever another device typed: $name",
      ({ edits }) => {
        expect(calendarOf(receiveInTurn(withTask, edits))).toEqual([
          "10-08 18:30 Basket, Gymnase",
        ])
      },
    )

    it.each(inBothOrders(forAll, forOne))(
      "keeps the place typed for it on another device: $name",
      ({ edits }) => {
        expect(calendarOf(receiveInTurn(withTask, edits))).toEqual([
          "10-08 18:30 Basket, Salle B",
          "10-15 18:30 Basket, Salle B",
          "10-22 18:30 Basket, Stade",
          "10-29 18:30 Basket, Salle B",
        ])
      },
    )
  })

  // Two readings of the same day that nothing tells apart: both stay, and none is lost.
  it.each(
    inBothOrders(
      {
        letter: "b",
        at: AT,
        writes: edited(
          content,
          { event: EVENT, day: RULE.from },
          { do: "change", repeat: null },
          "following",
        ),
      },
      {
        letter: "c",
        at: MEANWHILE,
        writes: edited(
          content,
          { event: EVENT, day: RULE.from },
          { do: "change", texts: { location: "Salle B" } },
          "this",
        ),
      },
    ),
  )(
    "shows the first date twice after 'Jamais' and a change of it: $name",
    ({ edits }) => {
      expect(calendarOf(receiveInTurn([series], edits)).toSorted()).toEqual([
        "10-08 18:30 Basket, Gymnase",
        "10-08 18:30 Basket, Salle B",
      ])
    },
  )

  it("puts the place of one and the title of the other on the same date", () => {
    const change = (letter: string, at: string, texts: object) => ({
      letter,
      at,
      writes: edited(
        content,
        { event: EVENT, day: OCTOBER_22.day },
        { do: "change", texts },
        "this",
      ),
    })
    const place = change("b", AT, { location: "Stade" })
    const title = change("c", MEANWHILE, { title: "Match" })
    for (const { edits } of inBothOrders(place, title))
      expect(calendarOf(receiveInTurn([series], edits))).toEqual([
        "10-08 18:30 Basket, Gymnase",
        "10-15 18:30 Basket, Gymnase",
        "10-22 18:30 Match, Stade",
        "10-29 18:30 Basket, Gymnase",
      ])
  })
})

// What the README of the folder shows to the two apps.
describe("the rows that wait after an edit", () => {
  const editOf = (write: SeriesWrite): Edit => {
    const { kind, record } = write
    if (write.do === "delete") return { do: "delete", kind, record }
    return { do: write.do, kind, record, fields: plain(write.fields) }
  }
  type Context = Parameters<QueueEdit>[1]
  const queueWrite = (write: SeriesWrite, context: Context) =>
    queueEdit(editOf(write), context).map((one) =>
      one.do === "queue" &&
      one.row.at === context.now &&
      "by" in write &&
      write.by === "repair"
        ? { ...one, row: { ...one.row, at: null } }
        : one,
    )

  it("have no time for a repair, and the one of the student otherwise", () => {
    const writes = edited(
      contentOf([item(kind, EVENT, PRACTICE)]),
      { event: EVENT, day: OCTOBER_22.day },
      { do: "change", texts: { location: "Stade" } },
      "this",
    )
    let count = 0
    const newId = () => id("7", (count += 1))
    const context = { memory: memory(), records: [], offers: [], newId }
    const rows = writes
      .flatMap((write) => queueWrite(write, { ...context, rows: [], now: AT }))
      .flatMap((one) => (one.do === "queue" ? [one.row] : []))
    expect(rows.map(({ kind: of, action, at }) => [of, action, at])).toEqual([
      [kind, "create", null],
      [kind, "set", AT],
      ["dateMark", "create", AT],
    ])
  })
})

// An event saved by an app that knew no repetition has neither `repeat` nor `partOf`. Its
// id is the one that a changed date of the 15th would have.
describe("an old event that starts to repeat, and a device where it is a changed date", () => {
  const FIFTEENTH = { event: EVENT, day: "2026-10-15" }
  const MATCH = getDerivedId("changedDate", FIFTEENTH.event, FIFTEENTH.day)
  const { repeat: _rule, partOf: _date, ...simple } = PRACTICE
  const match = {
    ...simple,
    title: "Match",
    time: { startsAt: "2026-10-15T16:30:00Z", endsAt: "2026-10-15T18:00:00Z" },
  }
  const series = item(kind, EVENT, PRACTICE)
  const both = [
    "10-08 18:30 Basket, Gymnase",
    "10-15 18:30 Basket, Gymnase",
    "10-15 18:30 Match, Gymnase",
    "10-22 18:30 Basket, Gymnase",
    "10-22 18:30 Match, Gymnase",
    "10-29 18:30 Basket, Gymnase",
  ]

  it("keeps every date of both on each side", async () => {
    const [write, ...others] = edited(
      contentOf([series, item(kind, MATCH, match)]),
      { event: MATCH, day: null },
      {
        do: "change",
        repeat: { unit: "week", until: "2026-10-22", zone: "Europe/Paris" },
      },
      "this",
    )
    if (write?.do !== "change" || others.length > 0)
      throw new Error("One change was expected")
    const inAccount = [
      stored(kind, EVENT, 40, PRACTICE),
      stored(kind, MATCH, 40, { ...match, ...plain(write.fields) }),
    ]
    const changedDate = { ...match, repeat: null, partOf: FIFTEENTH }
    const { after, sent } = await compareWith(
      { records: [series, item(kind, MATCH, changedDate)] },
      account(50, inAccount),
    )
    for (const records of [after.records, sent.records])
      expect(calendarOf(records).toSorted()).toEqual(both)
  })
})

// A series on Thursdays and Fridays, whose Friday 23 October was moved to the 24th. Then
// all of it became Thursdays only: that date is an event of its own, and still names the
// 23rd. On the device, it starts to repeat.
describe("a changed date that starts to repeat, and an account that has it once", () => {
  const FRIDAY = { event: EVENT, day: "2026-10-23" }
  const OWN = getDerivedId("changedDate", FRIDAY.event, FRIDAY.day)
  const typedFields = ["partOf", "repeat"]
  const THURSDAYS = [
    "10-08",
    "10-15",
    "10-22",
    "10-29",
    "11-05",
    "11-12",
    "11-19",
    "11-26",
  ].map((day) => `${day} 18:30 Basket, Gymnase`)
  const SATURDAY = "10-24 18:30 Basket, Gymnase"

  /** The records once a device wrote an edit, `leaveOut` being a planted mistake. */
  const write = (
    records: LocalRecord[],
    writes: SeriesWrite[],
    leaveOut?: string,
  ) => {
    let all = records
    for (const one of writes) {
      if (one.do === "delete") throw new Error("Nothing is deleted here")
      const before = all.find(({ record }) => record === one.record)
      const fields = Object.fromEntries(
        Object.entries({ ...before?.fields, ...plain(one.fields) }).filter(
          ([name]) => one.do !== "create" || name !== leaveOut,
        ),
      )
      all = [
        ...all.filter((other) => other !== before),
        item(one.kind, one.record, fields),
      ]
    }
    return all
  }

  function setUp(leaveOut?: string) {
    const at = (day: number, hour: number) =>
      new Date(Date.UTC(2026, 9, day, hour, 30))
    const time = (day: number) => ({
      startsAt: at(day, 16),
      endsAt: at(day, 18),
    })
    const rule = { ...RULE, weekdays: [4, 5], until: "2026-11-27" }
    const series = {
      ...PRACTICE,
      time: {
        startsAt: "2026-10-08T16:30:00Z",
        endsAt: "2026-10-08T18:30:00Z",
      },
      repeat: rule,
    }
    const start = [item(kind, EVENT, series)]
    const moved = write(
      start,
      edited(
        contentOf(start),
        { event: EVENT, day: FRIDAY.day },
        { do: "change", time: { before: time(23), after: time(24) } },
        "this",
      ),
      leaveOut,
    )
    const inAccount = write(
      moved,
      edited(
        contentOf(moved),
        { event: EVENT, day: "2026-10-08" },
        { do: "change", repeat: { weekdays: [4] } },
        "all",
      ),
    )
    const onDevice = write(
      inAccount,
      edited(
        contentOf(inAccount),
        { event: OWN, day: null },
        {
          do: "change",
          repeat: { unit: "week", until: "2026-12-05", zone: "Europe/Paris" },
        },
        "this",
      ),
    )
    const records = inAccount.map((one): StoredRecord =>
      stored(one.kind, one.record, 40, one.fields ?? {}),
    )
    return { onDevice, records }
  }

  const CASES: { name: string; device: Device }[] = [
    { name: "a device that remembers no account", device: {} },
    {
      name: "a device of another account",
      device: { memory: memory({ account: id("9", 9) }) },
    },
    {
      name: "a restore without a common epoch",
      device: { memory: memory({ epoch: BEFORE, position: 70 }) },
    },
  ]

  const join = async (
    { device }: (typeof CASES)[number],
    leaveOut?: string,
  ) => {
    const { onDevice, records } = setUp(leaveOut)
    return compareWith(
      { ...device, records: onDevice },
      account(50, records, {}),
    )
  }

  it("starts from the calendar of the account", () => {
    const { records, onDevice } = setUp()
    expect(calendarOf(downloadOf(account(50, records)).records)).toEqual(
      [...THURSDAYS, SATURDAY].toSorted(),
    )
    expect(calendarOf(onDevice)).toHaveLength(THURSDAYS.length + 7)
  })

  it.each(CASES)("keeps the first series whole: $name", async (scene) => {
    const { result, after, sent } = await join(scene)
    const expected = [...THURSDAYS, SATURDAY].toSorted()
    expect(calendarOf(after.records)).toEqual(expected)
    expect(calendarOf(sent.records)).toEqual(expected)
    expect(result.differences.map((one) => one.field)).toContain("repeat")
    expect(after.queue.filter(({ record }) => record === OWN)).toEqual([])
  })

  // Why the creation says `repeat: null`: the account would take the rule of the device
  // and keep its own `partOf`.
  it.each(CASES)("would lose dates without `repeat`: $name", async (scene) => {
    const { after, sent } = await join(scene, "repeat")
    for (const records of [after.records, sent.records])
      expect(calendarOf(records)).not.toEqual(expect.arrayContaining(THURSDAYS))
  })

  it("repeats when the same account receives its queue", async () => {
    const { onDevice, records } = setUp()
    const queue = typedFields.map((name, rank) =>
      row({ kind, record: OWN }, id("7", rank + 1), [name]),
    )
    const { after, sent } = await compareWith(
      { records: onDevice, queue, memory: memory() },
      account(50, records),
    )
    for (const all of [after.records, sent.records]) {
      const calendar = calendarOf(all)
      expect(calendar).toEqual(expect.arrayContaining(THURSDAYS))
      expect(calendar).toContain("10-31 18:30 Basket, Gymnase")
      expect(calendar).toContain("12-05 18:30 Basket, Gymnase")
      expect(calendar).toHaveLength(THURSDAYS.length + 7)
    }
  })
})
