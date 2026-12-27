import { expect, it } from "vitest"
import type {
  Contents,
  LocalRecord,
  OfferedText,
  QueueRow,
} from "../../../src/sync/contract"
import { compare } from "../../../src/sync/comparison"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { getEarlierId } from "../../../src/sync/engine/earlierOffers"
import { addDays } from "./calendar"
import {
  checkAdded,
  checkOffers,
  checkQuestion,
  type GoneBy,
  type Joining,
} from "./joining"
import type { Dump } from "./judge"
import { markOf } from "./series"

// Another rule often sees the same loss later. So each reason that a hidden line
// may go with is tried here alone.

const EVENT = {
  kind: "personalEvent",
  record: "00000000-0000-4000-8000-000000000001",
  fields: { title: "Dentist", description: "typed" },
}
const LINE: OfferedText = {
  ...EVENT,
  tasks: [],
  deletedHere: false,
  offeredAt: "2026-10-01T08:00:00Z",
  closed: true,
  restored: true,
}
const BACK = { ...EVENT, record: getRestoredId(EVENT) }
const TWIN = { ...EVENT, record: "00000000-0000-4000-8000-000000000002" }

const toDump = (...items: readonly LocalRecord[]): Dump =>
  new Map(items.map((item) => [`${item.kind}/${item.record}`, item]))

/** The line ends with this join, or not. Its item is on the screen, or is not. */
const endLine =
  (
    { before = toDump(), account = toDump(), after = toDump() },
    reason?: GoneBy,
    {
      areKept = true,
      isAdded = true,
      line = LINE,
      closed = [],
      deleted = [],
      offers = [],
    }: {
      areKept?: boolean
      isAdded?: boolean
      line?: OfferedText
      /** Lines that the student closed, before and after. */
      closed?: readonly OfferedText[]
      deleted?: readonly LocalRecord[]
      offers?: OfferedText[]
    } = {},
  ) =>
  () => {
    const joining: Joining = {
      before: { dump: before, queue: [], offers: [line, ...closed] },
      after: { dump: after, queue: [], offers: [...offers, ...closed] },
      account,
      deleted: new Set(toDump(...deleted).keys()),
      setAside: null,
      earlierCopy: null,
      isCopyOver: false,
      addressOf: (token) => token,
      knows: () => true,
    }
    return checkOffers(joining, { areKept, isAdded, whyGone: () => reason })
  }

it.each(["damaged", "setAside", "deleted"] as const)(
  "lets the line go when its item was %s",
  (reason) => {
    expect(endLine({}, reason)).not.toThrow()
  },
)

it("refuses it when nothing explains where the item is", () => {
  expect(endLine({})).toThrow("is no longer offered")
})

it("refuses it when the item is on the screen, whatever happened before", () => {
  expect(endLine({ before: toDump(BACK) }, "damaged")).toThrow(
    "is no longer offered",
  )
})

it("lets it go with an event of the account that took all that was typed", () => {
  const before = toDump(BACK)
  const account = toDump({ ...TWIN, fields: { title: "Dentist" } })
  const after = toDump(TWIN)
  expect(endLine({ before, account, after })).not.toThrow()
})

it("lets a value go that was on the screen: the join has rules for it", () => {
  const before = toDump(BACK)
  const account = toDump({ ...TWIN, fields: { title: "Dentist" } })
  const joining = { before, account, after: account }
  expect(endLine(joining)).not.toThrow()
  // A return to the own account, or [Do not add]: no such rule looks there.
  expect(endLine(joining, undefined, { isAdded: false })).toThrow(
    "is no longer offered",
  )
})

it("refuses it when a value was neither on the screen nor in the account", () => {
  const before = toDump({ ...BACK, fields: { title: "Dentist" } })
  const account = toDump({ ...TWIN, fields: { title: "Dentist" } })
  expect(endLine({ before, account, after: account })).toThrow(
    "is no longer offered",
  )
})

it("refuses it when the join cannot have put the two together", () => {
  const before = toDump(BACK)
  const account = toDump({
    ...TWIN,
    fields: { title: "Dentist", description: "another" },
  })
  expect(endLine({ before, account, after: account })).toThrow(
    "is no longer offered",
  )
})

it("refuses it when the item was gone before it could meet that event", () => {
  const twin = toDump(TWIN)
  expect(endLine({ account: twin, after: twin })).toThrow(
    "is no longer offered",
  )
})

it("finds a hidden text in the line of the item that was on the screen", () => {
  const line = { ...LINE, record: BACK.record, closed: false, restored: false }
  const before = toDump(BACK)
  const endWith = (after: OfferedText, dump = before) =>
    endLine({ before: dump }, undefined, { offers: [after] })
  expect(endWith(line)).not.toThrow()
  // Another text, a line in no open list, or a text that was not on the screen.
  const another = { ...line, fields: { title: "Dentist" } }
  for (const after of [
    another,
    { ...line, closed: true },
    { ...line, closed: true, restored: true },
  ])
    expect(endWith(after)).toThrow("is no longer offered")
  expect(endWith(line, toDump())).toThrow("is no longer offered")
  // The student had a line on this list, and it is not there any more.
  const open = { ...LINE, closed: false, restored: false }
  expect(
    endLine({ before }, undefined, { line: open, offers: [line] }),
  ).toThrow("is no longer offered")
})

it("finds it in a line that was closed only when the account deleted the item", () => {
  const closed = [{ ...LINE, record: BACK.record, restored: false }]
  const before = toDump(BACK)
  const deleted = [BACK]
  expect(endLine({ before }, undefined, { closed, deleted })).not.toThrow()
  // The item is still there, or the account said nothing of it.
  for (const [after, more] of [
    [before, { closed }],
    [before, { closed, deleted }],
    [toDump(), { closed }],
    [toDump(), { closed, deleted, isAdded: false }],
  ] as const)
    expect(endLine({ before, after }, undefined, more)).toThrow(
      "is no longer offered",
    )
})

const MOVED = { ...LINE, record: getEarlierId(LINE), restored: false }

it("finds a line that moved, when it has the same text", () => {
  for (const closed of [true, false])
    expect(
      endLine({}, undefined, { offers: [{ ...MOVED, closed }] }),
    ).not.toThrow()
  const another = { ...MOVED, fields: { title: "Dentist" } }
  expect(endLine({}, undefined, { offers: [another] })).toThrow(
    "is no longer offered",
  )
})

it("finds a line that moved on, when one of the same text waits there", () => {
  const next = { ...MOVED, record: getEarlierId(MOVED) }
  const waiting = { ...MOVED, restored: true }
  const endWith = (...closed: OfferedText[]) =>
    endLine({}, undefined, { offers: [next], closed })
  expect(endWith(waiting)).not.toThrow()
  expect(endWith()).toThrow("is no longer offered")
})

it("refuses a line that moved where the student cannot see it", () => {
  const offers = [{ ...MOVED, restored: true }]
  expect(endLine({}, undefined, { offers })).toThrow("is no longer offered")
})

it("refuses a line that moved, and that is not as the student left it", () => {
  for (const closed of [true, false]) {
    const line = { ...LINE, restored: false, closed }
    const endWith = (after: OfferedText) =>
      endLine({}, undefined, { line, offers: [after] })
    expect(endWith({ ...MOVED, closed })).not.toThrow()
    expect(endWith({ ...MOVED, closed: !closed })).toThrow(
      "is no longer offered",
    )
  }
  // Closed, then hidden: it is in no list any more.
  const line = { ...LINE, restored: false }
  expect(endLine({}, undefined, { line, offers: [LINE] })).toThrow(
    "is no longer offered",
  )
})

it("lets a task that moved follow its event, when that one is back", () => {
  const event = { kind: "personalEvent", record: EVENT.record }
  const toTask = (owner: string): OfferedText => ({
    ...LINE,
    kind: "task",
    fields: { text: "typed", owner: { personalEvent: owner } },
  })
  const line = toTask(event.record)
  const endWith = (owner: string, ...shown: readonly LocalRecord[]) => {
    const record = getEarlierId(line)
    const offers = [{ ...toTask(owner), record, restored: false }]
    return endLine({ after: toDump(...shown) }, undefined, { line, offers })
  }
  expect(endWith(BACK.record, BACK)).not.toThrow()
  // The event is not back, it never went, or the task goes to another one.
  expect(endWith(BACK.record)).toThrow("is no longer offered")
  expect(endWith(BACK.record, BACK, EVENT)).toThrow("is no longer offered")
  expect(endWith(TWIN.record, BACK, TWIN)).toThrow("is no longer offered")
})

it("never lets a line go on to another student, whatever the reason", () => {
  const kept = { areKept: false, offers: [LINE] }
  const twin = toDump(TWIN)
  for (const reason of ["damaged", "setAside", "deleted"] as const)
    expect(endLine({}, reason, kept)).toThrow("still offered to somebody else")
  // The same event of the account changes nothing.
  expect(endLine({ account: twin, after: twin }, "damaged", kept)).toThrow(
    "still offered to somebody else",
  )
})

// An offered text says the event of its task, or the family of its date. Both are the
// ones of the account once they met one there, whatever the student answered.
const RULE = {
  from: "2026-10-05",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const LATER = "2026-10-12"
const series = (record: string, shift = 0): LocalRecord => ({
  ...EVENT,
  record,
  fields: { title: "Swim", repeat: { ...RULE, shift } },
})
const toLine = (kind: string, fields: LocalRecord["fields"]): OfferedText => ({
  ...LINE,
  kind,
  record: "00000000-0000-4000-8000-000000000003",
  fields,
  closed: false,
  restored: false,
})
/** The device holds the first of these, and the account the second one. */
const endOffer = (
  [was, now]: readonly [LocalRecord, LocalRecord],
  line: OfferedText,
  after: OfferedText,
) =>
  [true, false].map((isAdded) =>
    endLine(
      { before: toDump(was), account: toDump(now), after: toDump(now) },
      undefined,
      { line, offers: [after], isAdded },
    ),
  )

it("asks that an offered task names the event that its own one met", () => {
  const task = (owner: string) =>
    toLine("task", { text: "Goggles", owner: { personalEvent: owner } })
  const pairs = [
    [EVENT, TWIN],
    [series(EVENT.record), series(TWIN.record)],
  ] as const
  for (const pair of pairs) {
    const line = task(EVENT.record)
    for (const end of endOffer(pair, line, task(TWIN.record)))
      expect(end).not.toThrow()
    for (const end of endOffer(pair, line, line))
      expect(end).toThrow("is no longer offered")
  }
  // It did not meet the other one, so nothing changes.
  const other = { ...TWIN, fields: { title: "Swim" } }
  const line = task(EVENT.record)
  for (const end of endOffer([EVENT, other], line, line))
    expect(end).not.toThrow()
  for (const end of endOffer([EVENT, other], line, task(TWIN.record)))
    expect(end).toThrow("is no longer offered")
})

it("asks that an offered date names the family that its own one met", () => {
  const date = (event: string, day = LATER) =>
    toLine("personalEvent", {
      title: "Match",
      repeat: null,
      partOf: { event, day },
    })
  const line = date(EVENT.record)
  const pair = [series(EVENT.record), series(TWIN.record)] as const
  for (const end of endOffer(pair, line, date(TWIN.record)))
    expect(end).not.toThrow()
  for (const wrong of [line, date(TWIN.record, "2026-10-13")])
    for (const end of endOffer(pair, line, wrong))
      expect(end).toThrow("is no longer offered")
  // The one of the account was moved by a day: its names are those of the day before.
  const moved = [series(EVENT.record), series(TWIN.record, 1)] as const
  for (const end of endOffer(moved, line, date(TWIN.record, "2026-10-11")))
    expect(end).not.toThrow()
  for (const end of endOffer(moved, line, date(TWIN.record)))
    expect(end).toThrow("is no longer offered")
})

/** Its name is the day that it had before its series moved. */
const laterLine = (family: string, shift: number, title = "Late") =>
  toLine("personalEvent", {
    title,
    repeat: { ...RULE, from: LATER, shift },
    partOf: { event: family, day: addDays(LATER, -shift) },
  })

it("asks that a later series is offered on its days, under the id of its text", () => {
  const [was, now] = [laterLine(EVENT.record, 1), laterLine(TWIN.record, 0)]
  const endWith = (after: OfferedText) => () =>
    endLine(
      {
        before: toDump(series(EVENT.record, 1)),
        account: toDump(series(TWIN.record)),
        after: toDump(series(TWIN.record)),
      },
      undefined,
      { line: was, offers: [after] },
    )()
  expect(endWith(now)).not.toThrow()
  for (const wrong of [
    { ...now, record: getEarlierId(now) },
    { ...now, fields: { ...now.fields, repeat: was.fields.repeat ?? null } },
  ])
    expect(endWith(wrong)).toThrow("is no longer offered")

  // The line of an earlier text, beside the one of the item.
  const earlier = { ...was, record: getEarlierId(was) }
  const newer = laterLine(EVENT.record, 1, "Polo")
  const newerNow = laterLine(TWIN.record, 0, "Polo")
  const joining = (...lines: OfferedText[]): Joining => ({
    before: {
      dump: toDump(series(EVENT.record, 1)),
      queue: [],
      offers: [newer, earlier],
    },
    after: {
      dump: toDump(series(TWIN.record)),
      queue: [],
      offers: [newerNow, ...lines],
    },
    account: toDump(series(TWIN.record)),
    deleted: new Set(),
    setAside: null,
    earlierCopy: null,
    isCopyOver: false,
    addressOf: (token) => token,
    knows: () => true,
  })
  const end =
    (...lines: OfferedText[]) =>
    () =>
      checkOffers(joining(...lines), {
        areKept: true,
        isAdded: true,
        whyGone: () => undefined,
      })
  const right = { ...now, record: getEarlierId(now) }
  expect(end(right)).not.toThrow()
  for (const wrong of [
    { ...right, closed: true },
    { ...right, fields: newerNow.fields },
    { ...right, record: TWIN.record },
  ])
    expect(end(wrong)).toThrow("is no longer offered")
  // Each of the two would give the dates back.
  const old = { ...right, record: earlier.record }
  expect(end(right, old)).toThrow("is offered twice")
})

// With its names, or with those that this device had.
it.each([1, -2])(
  "asks that an earlier line is there once when its series moved by %i days",
  (shift) => {
    const FAMILIES = { here: EVENT.record, there: TWIN.record }
    const [was, now] = [
      { family: FAMILIES.here, shift },
      { family: FAMILIES.there, shift: 0 },
    ].map(({ family, shift: days }) => ({
      polo: laterLine(family, days, "Polo"),
      first: laterLine(family, days, "Late"),
      series: series(family, days),
    }))
    if (!was || !now) throw new Error("no series")
    const nameOf = (line: OfferedText) => ({
      ...line,
      record: getEarlierId(line),
    })
    const [old, renamed] = [nameOf(was.first), nameOf(now.first)]
    const account = toDump(now.series)
    const end =
      (isAdded: boolean, ...offers: OfferedText[]) =>
      () =>
        checkOffers(
          {
            before: {
              dump: toDump(was.series),
              queue: [],
              offers: [was.polo, old],
            },
            after: { dump: account, queue: [], offers: [now.polo, ...offers] },
            account,
            deleted: new Set(),
            setAside: null,
            earlierCopy: null,
            isCopyOver: false,
            addressOf: (token) => token,
            knows: () => true,
          },
          { areKept: true, isAdded, whyGone: () => undefined },
        )
    for (const isAdded of [true, false]) {
      expect(end(isAdded, renamed)).not.toThrow()
      for (const twice of [old, { ...renamed, record: old.record }])
        expect(end(isAdded, renamed, twice)).toThrow("is offered twice")
    }
  },
)

/** The last screen says it, and `checkAdded` does not read it. */
const NOTHING: Contents = {
  calendars: [],
  personalEvents: 0,
  tasks: 0,
  subjects: 0,
  classMarks: 0,
}
/** The device adds all of `here`, and `after` is what it holds then. */
const endAdding =
  (
    here: readonly LocalRecord[],
    there: readonly LocalRecord[],
    after: readonly LocalRecord[],
  ) =>
  () => {
    const [before, account] = [toDump(...here), toDump(...there)]
    const queue = after
      .filter(({ kind, record }) => !account.has(`${kind}/${record}`))
      .map(({ kind, record, fields }): QueueRow => ({
        id: record,
        kind,
        record,
        action: "create",
        fields: Object.keys(fields),
        at: null,
        seen: 0,
        replaces: [],
        accepted: null,
        refused: [],
      }))
    checkAdded(
      {
        before: { dump: before, queue: [], offers: [] },
        after: { dump: toDump(...after), queue, offers: [] },
        account,
        deleted: new Set(),
        setAside: { savedAt: LINE.offeredAt, dump: before },
        earlierCopy: null,
        isCopyOver: false,
        addressOf: (token) => token,
        knows: () => true,
      },
      { contents: NOTHING, differences: [] },
      null,
    )
  }

const LAST = "00000000-0000-4000-8000-000000000004"
/** The device moved its series by a day, so its names are those of the day before. */
const DATES = {
  "a changed date": (family: string, day: string): LocalRecord => ({
    ...EVENT,
    record: LAST,
    fields: { title: "Match", repeat: null, partOf: { event: family, day } },
  }),
  "a hidden date": (family: string, day: string): LocalRecord => ({
    kind: "dateMark",
    record: markOf({ event: family, day }),
    fields: { date: { event: family, day }, hidden: true },
  }),
}
const [HERE, THERE] = [series(EVENT.record, 1), series(TWIN.record)]

it.each(Object.entries(DATES))(
  "asks that %s has the name of the family that its own one met",
  (_, date) => {
    const was = date(EVENT.record, "2026-10-11")
    const end = (now: LocalRecord) =>
      endAdding([HERE, was], [THERE], [THERE, now])
    expect(end(date(TWIN.record, LATER))).not.toThrow()
    for (const wrong of [
      was,
      date(TWIN.record, "2026-10-11"),
      date(LAST, LATER),
    ])
      expect(end(wrong)).toThrow("is gone from the device")
    // The account has this one too: it stays one.
    const same = date(TWIN.record, LATER)
    const twin = { ...same, ...(same.record === LAST && { record: "twin" }) }
    const both = [THERE, twin]
    expect(endAdding([HERE, was], both, both)).not.toThrow()
  },
)

it("asks that a later series stays on its days in the family that its own one met", () => {
  const later = (family: string, day: string, shift: number): LocalRecord => ({
    ...EVENT,
    record: LAST,
    fields: {
      title: "Late",
      repeat: { ...RULE, from: LATER, shift },
      partOf: { event: family, day },
    },
  })
  const end = (now: LocalRecord) =>
    endAdding(
      [HERE, later(EVENT.record, "2026-10-11", 1)],
      [THERE],
      [THERE, now],
    )
  expect(end(later(TWIN.record, LATER, 0))).not.toThrow()
  for (const wrong of [
    later(TWIN.record, LATER, 1),
    later(TWIN.record, LATER, 2),
    later(EVENT.record, "2026-10-11", 1),
  ])
    expect(end(wrong)).toThrow("is gone from the device")
})

/** A series of one family, on each day between two. */
const partFrom = (from: string, until: string, more: object = {}) => ({
  title: "Swim",
  repeat: { ...RULE, unit: "day", from, until, ...more },
})
const HOUR = {
  startsAt: "2026-10-01T08:00:00Z",
  endsAt: "2026-10-01T09:00:00Z",
}
const WHOLE = partFrom("2026-10-01", "2026-10-20")
const inFamily = (day: string) => ({ partOf: { event: EVENT.record, day } })

// No script cuts a series twice around a day, or moves one: the engine is asked alone.
it.each([
  [
    "between two later series",
    "2026-10-09",
    [
      WHOLE,
      {
        ...partFrom("2026-10-08", "2026-10-08"),
        ...inFamily("2026-10-08"),
      },
      {
        ...partFrom("2026-10-10", "2026-10-20"),
        ...inFamily("2026-10-10"),
      },
    ],
    4,
  ],
  [
    "on the day of a later series, whose rule begins after it",
    "2026-10-08",
    [
      WHOLE,
      {
        ...partFrom("2026-10-10", "2026-10-20"),
        ...inFamily("2026-10-08"),
      },
    ],
    3,
  ],
  [
    "that opens a series moved to later days",
    "2026-10-08",
    [partFrom("2026-10-10", "2026-10-20", { shift: 2 })],
    1,
  ],
  [
    "from before a series moved to earlier days",
    "2026-10-09",
    [partFrom("2026-10-08", "2026-10-18", { shift: -2 })],
    2,
  ],
] as const)("counts a changed date %s as the app does", (_, day, all, told) => {
  const toEvent = (fields: LocalRecord["fields"], index: number) => ({
    ...EVENT,
    record: `00000000-0000-4000-8000-00000000000${index + 1}`,
    fields: { time: HOUR, ...fields },
  })
  const records = [
    ...all,
    { title: "Match", repeat: null, ...inFamily(day) },
  ].map(toEvent)
  const { sheet } = compare({
    device: {
      memory: null,
      records,
      queue: [],
      offers: [],
      setAside: null,
      download: null,
      revision: 1,
    },
    download: {
      account: "account",
      epoch: "epoch",
      position: 0,
      restores: [],
      count: 0,
    },
    downloaded: [],
    account: "open",
    person: "person",
    calendarMatches: [],
    now: LINE.offeredAt,
    newId: () => "new",
  })
  const both = { dump: toDump(...records), queue: [], offers: [] }
  const joining: Joining = {
    before: both,
    after: both,
    account: toDump(),
    deleted: new Set(),
    setAside: null,
    earlierCopy: null,
    isCopyOver: false,
    addressOf: (token) => token,
    knows: () => true,
  }
  const end = (personalEvents: number) => () => {
    if (!sheet) throw new Error("no question")
    const onDevice = { ...sheet.onDevice, personalEvents }
    const said = { ...sheet, onDevice }
    checkQuestion(said, joining, { isOpen: true, isOther: false })
  }
  expect(sheet?.onDevice.personalEvents).toBe(told)
  expect(end(told)).not.toThrow()
  for (const wrong of [told - 1, told + 1]) expect(end(wrong)).toThrow("JOIN")
})
