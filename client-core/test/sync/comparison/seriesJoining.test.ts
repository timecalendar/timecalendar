import { runnerImport } from "vite"
import { describe, expect, it } from "vitest"
import type {
  AnyRecord,
  Compare,
  Fields,
  LocalRecord,
} from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import { DENTIST, id, stored } from "../examples/data"
import { type Bug, plant } from "../simulator/bugs"
import { account, compareWith, find, item } from "./helpers"
import {
  countEvents,
  createFamilies,
  type FamilyPair,
  haveNoFamilyInCommon,
  judgeJoining,
  listDates,
  listUnlike,
  nameEarlier,
} from "./seriesPairs"

// Joining an account with repeating events, as docs/projects/repeating-events/design.md
// says ("Joining an account"). HERE is the device, THERE the account.

const HERE = id("e", 1)
const THERE = id("e", 2)
const RULE = {
  from: "2026-10-20",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const [DAY, NEXT_DAY] = ["2026-10-27", "2026-11-03"]
const SWIM = { ...DENTIST, title: "Natation" }
const SERIES = { ...SWIM, repeat: RULE }

const event = (record: string, fields: Fields) =>
  item("personalEvent", record, fields)
const markId = (family: string, day: string) =>
  getDerivedId("dateMark", family, day)
const mark = (family: string, day = DAY, hidden = true) =>
  item("dateMark", markId(family, day), {
    date: { event: family, day },
    hidden,
  })
/** An event of a family: with a rule a later series, without one a changed date. */
const member = (
  record: string,
  family: string,
  fields: Fields = {},
  day = DAY,
) =>
  event(record, {
    ...SWIM,
    repeat: null,
    partOf: { event: family, day },
    ...fields,
  })
const task = (owner: string) =>
  item("task", id("a", 1), {
    owner: { personalEvent: owner },
    text: "Bonnet",
    done: false,
    position: "a0",
  })

const accountWith = (items: readonly LocalRecord[]) =>
  account(
    50,
    items.map(({ kind, record, fields }, rank) =>
      stored(kind, record, rank + 1, fields),
    ),
  )
const join = (
  here: readonly LocalRecord[],
  there: readonly LocalRecord[],
  options: Parameters<typeof compareWith>[2] = {},
) => compareWith({ records: here }, accountWith(there), options)
const idsOf = (
  records: readonly (LocalRecord | AnyRecord)[],
  kind = "personalEvent",
) =>
  records
    .filter((one) => one.kind === kind)
    .map(({ record }) => record)
    .toSorted()

const itemsOf = (records: readonly (LocalRecord | AnyRecord)[]) =>
  records.flatMap(({ kind, record, fields }) =>
    fields ? [{ kind, record, fields }] : [],
  )

describe("first series meet first series", () => {
  it("one typed on both sides is one, and its task follows it", async () => {
    const { after, result } = await join(
      [event(HERE, SERIES), task(HERE)],
      [event(THERE, SERIES)],
    )
    expect(idsOf(after.records)).toEqual([THERE])
    expect(
      find(after.records, { kind: "task", record: id("a", 1) }),
    ).toMatchObject({ fields: { owner: { personalEvent: THERE } } })
    expect(result.differences).toEqual([])
  })

  it.each([
    ["an event without a rule", { repeat: undefined }],
    ["an event whose rule was cleared", { repeat: null }],
    ["one of every month", { repeat: { ...RULE, unit: "month" } }],
    ["one that ends", { repeat: { ...RULE, until: "2026-12-15" } }],
    [
      "one that was moved to another day",
      { repeat: { ...RULE, from: "2026-10-21", shift: 1 } },
    ],
    ["one with another note", { description: "Lunettes", repeat: RULE }],
  ])("stays beside %s", async (_, { repeat, ...fields }) => {
    const other = {
      ...SWIM,
      ...fields,
      ...(repeat !== undefined && { repeat }),
    }
    const mine = { ...SERIES, description: "Bonnet" }
    for (const [here, there] of [
      [mine, other],
      [other, mine],
    ] as const) {
      const noted =
        "description" in fields ? here : { ...here, description: "" }
      const { after } = await join([event(HERE, noted)], [event(THERE, there)])
      expect(idsOf(after.records)).toEqual([HERE, THERE])
    }
  })

  it("does not meet a changed date of the account", async () => {
    const theirs = [event(id("e", 3), { ...SERIES, title: "Piscine" })]
    const { after } = await join(
      [event(HERE, SERIES)],
      [...theirs, member(THERE, id("e", 3), {}, "2026-10-20")],
    )
    expect(idsOf(after.records)).toHaveLength(3)
    expect(
      find(after.records, { kind: "personalEvent", record: HERE })?.fields,
    ).toEqual(SERIES)
  })

  it("does not meet as an ordinary event when it names a family", async () => {
    // Of a series that is gone: the calendar shows an event like any other.
    const { after } = await join(
      [member(HERE, id("e", 3))],
      [event(THERE, SWIM)],
    )
    expect(idsOf(after.records)).toEqual([HERE, THERE])
  })

  // The account has a part of the family of the device already: the student joins again.
  it.each([
    ["a live", false],
    ["a deleted", true],
  ])(
    "keeps its name when the account has %s part of its family",
    async (_, isDeleted) => {
      const part = member(id("e", 3), HERE)
      const { kind, record, fields } = part
      const gone = {
        kind,
        record,
        version: 40,
        deleted: true,
        discarded: fields,
      } as const
      const there = [event(THERE, SERIES), ...(isDeleted ? [] : [part])]
      const state = accountWith(there)
      const { after } = await compareWith(
        { records: [event(HERE, SERIES)] },
        isDeleted ? { ...state, records: [...state.records, gone] } : state,
      )
      expect(idsOf(after.records)).toEqual(
        expect.arrayContaining([HERE, THERE]),
      )
    },
  )
})

describe("two families that met", () => {
  const mine = event(HERE, SERIES)
  const theirs = event(THERE, SERIES)
  const later = { repeat: { ...RULE, from: DAY } }
  const [own, other] = [id("e", 5), id("e", 6)]

  it("have one later series from the same day, and one event for a date", async () => {
    const { after } = await join(
      [
        mine,
        member(own, HERE, later),
        member(id("e", 7), HERE, { location: "Bassin" }, NEXT_DAY),
        task(id("e", 7)),
      ],
      [
        theirs,
        member(other, THERE, later),
        member(id("e", 8), THERE, { location: "Bassin" }, NEXT_DAY),
      ],
    )
    expect(idsOf(after.records)).toEqual([THERE, other, id("e", 8)])
    expect(
      find(after.records, { kind: "task", record: id("a", 1) })?.fields,
    ).toMatchObject({ owner: { personalEvent: id("e", 8) } })
  })

  it.each([
    [
      "two notes for one date",
      { description: "Bonnet" },
      { description: "Lunettes" },
      DAY,
    ],
    ["a later series and a changed date of one day", later, {}, DAY],
    ["the same change on two dates", {}, {}, NEXT_DAY],
  ])("keep %s, all in the family of the account", async (_, a, b, day) => {
    const { after, sent } = await join(
      [mine, member(own, HERE, a, day)],
      [theirs, member(other, THERE, b)],
    )
    expect(idsOf(after.records)).toEqual([THERE, own, other])
    for (const { records } of [after, sent])
      expect(
        find(records, { kind: "personalEvent", record: own })?.fields,
      ).toEqual(member(own, THERE, a, day).fields)
  })

  it("have their marks under the name of the account", async () => {
    const { after, sent, result } = await join(
      [mine, mark(HERE), mark(HERE, NEXT_DAY)],
      [theirs, mark(THERE, NEXT_DAY)],
    )
    const marks = [markId(THERE, DAY), markId(THERE, NEXT_DAY)].toSorted()
    expect(idsOf(after.records, "dateMark")).toEqual(marks)
    expect(after.queue).toMatchObject([
      { kind: "dateMark", record: markId(THERE, DAY), action: "create" },
    ])
    expect(
      find(sent.records, { kind: "dateMark", record: markId(THERE, DAY) })
        ?.fields,
    ).toEqual(mark(THERE).fields)
    // The date was hidden here and is now hidden in the account, with no question.
    expect(result.sheet).toBeNull()
  })

  it("keep the mark of the account when one side shows the date again", async () => {
    const { after, result } = await join(
      [mine, mark(HERE)],
      [theirs, mark(THERE, DAY, false)],
    )
    expect(
      find(after.records, { kind: "dateMark", record: markId(THERE, DAY) })
        ?.fields?.["hidden"],
    ).toBe(false)
    expect(result.differences).toMatchObject([
      { kind: "dateMark", field: "hidden", onDevice: true, inAccount: false },
    ])
  })

  // A weekly event here, and in the account one date that was moved: the account keeps
  // all the dates of its series.
  it("are not needed for a changed date to stay what it is", async () => {
    const { after } = await join(
      [event(HERE, SERIES)],
      [event(THERE, { ...SERIES, title: "Piscine" }), member(other, THERE)],
    )
    expect(idsOf(after.records)).toEqual([HERE, THERE, other])
    expect(
      find(after.records, { kind: "personalEvent", record: other })?.fields,
    ).toEqual(member(other, THERE).fields)
  })
})

describe("the sheet", () => {
  const family = [
    event(HERE, SERIES),
    member(id("e", 5), HERE),
    member(id("e", 6), HERE, {}, NEXT_DAY),
    mark(HERE, "2026-11-10"),
  ]

  it("counts a series as one event, on both sides", async () => {
    const { result } = await join([...family, event(THERE, SWIM)], [])
    expect(result.sheet).toMatchObject({
      onDevice: { personalEvents: 2 },
      inAccount: { personalEvents: 0 },
      added: { personalEvents: 2 },
    })
    const back = await join([event(id("e", 9), SWIM)], family)
    expect(back.result.sheet).toMatchObject({
      onDevice: { personalEvents: 1 },
      inAccount: { personalEvents: 1 },
      added: { personalEvents: 1 },
    })
  })

  it("counts the changed dates when they are all there is to add", async () => {
    const { result } = await join(family, family.slice(0, 1))
    expect(result.sheet?.added.personalEvents).toBe(2)
    const extra = event(id("e", 9), { ...SWIM, title: "Piscine" })
    const more = await join([...family, extra], family.slice(0, 1))
    expect(more.result.sheet?.added.personalEvents).toBe(1)
  })
})

// --- Once more, or on another day at first --------------------------------------

const [BACK, OTHER] = [id("e", 3), id("e", 4)]
const START = "2026-10-20"
const ENDS = { ...RULE, until: "2026-11-17" }
const ALL = [START, DAY, NEXT_DAY, "2026-11-10", "2026-11-17"]
/** All its dates but the one that is removed in most of these. */
const LEFT = ALL.filter((day) => day !== DAY)
const on = (day: string) => ({
  startsAt: `${day}T15:00:00.000Z`,
  endsAt: `${day}T15:45:00.000Z`,
})
const LESSON = { ...SWIM, time: on(START), repeat: ENDS }
const first = (record: string, fields: Fields = {}) =>
  event(record, { ...LESSON, ...fields })
const back = (record: string, family: string, fields: Fields = {}) =>
  first(record, { partOf: { event: family, day: START }, ...fields })

/** What the student reads: the days, with the title when it is another one. */
const daysOf = (records: readonly (LocalRecord | AnyRecord)[]) => {
  const items = itemsOf(records)
  return listDates(items)
    .toSorted((a, b) => a.startsAt - b.startsAt)
    .map(({ event: record, startsAt }) => {
      const one = items.find((other) => other.record === record)
      const title = one?.fields["title"] as string
      const day = new Date(startsAt).toISOString().slice(0, 10)
      return title === SWIM.title ? day : `${day} ${title}`
    })
}
const isOneSeries = async (
  here: readonly LocalRecord[],
  there: readonly LocalRecord[],
  { record, days = LEFT }: { record: string; days?: readonly string[] },
) => {
  const { after, sent, result } = await join(here, there)
  const series = after.records.filter(({ fields }) => fields["repeat"])
  expect(idsOf(series)).toEqual([record])
  expect(daysOf(after.records)).toEqual(days)
  expect(daysOf(sent.records)).toEqual(days)
  return result
}

describe("a series that came back", () => {
  it.each([
    ["here", [back(BACK, HERE), mark(HERE)], [first(THERE)], THERE],
    ["in the account", [first(HERE), mark(HERE)], [back(BACK, THERE)], BACK],
    [
      "on both sides",
      [back(BACK, HERE), mark(HERE)],
      [back(OTHER, THERE)],
      OTHER,
    ],
    [
      "here, and the account has the first one",
      [back(BACK, HERE), mark(HERE)],
      [first(HERE)],
      HERE,
    ],
    [
      "in the account, and the device has the first one",
      [first(HERE), mark(HERE)],
      [back(BACK, HERE)],
      BACK,
    ],
  ])(
    "is one with its equal when it came back %s",
    async (_, here, there, record) => {
      const result = await isOneSeries(here, there, { record })
      // A place that was taken from the account shows nowhere.
      expect(result.differences).toEqual([])
    },
  )

  it("is one in another color, and the color is said", async () => {
    const red = { color: "#FF0000" }
    const result = await isOneSeries(
      [back(BACK, HERE, red), mark(HERE)],
      [first(THERE)],
      { record: THERE },
    )
    expect(result.differences).toEqual([
      {
        kind: "personalEvent",
        record: THERE,
        name: SWIM.title,
        field: "color",
        onDevice: red.color,
        inAccount: SWIM.color,
      },
    ])
  })

  it("stays when two series start on the first day of its family", async () => {
    const twice = [first(HERE), back(BACK, HERE)]
    const { after } = await join(twice, [first(THERE)])
    expect(idsOf(after.records)).toEqual([HERE, THERE, BACK])
  })
})

describe("a series that was moved to its days", () => {
  // Typed on Monday, then moved to Tuesday with all its dates: they have the names of
  // the Mondays. The other one was typed on Tuesday.
  const MOVED = { repeat: { ...ENDS, shift: 1 } }
  const movedFamily = (family: string) => [
    first(family, MOVED),
    mark(family, "2026-10-26"),
    member(
      id("e", 5),
      family,
      { title: "Match", time: on("2026-11-04") },
      "2026-11-02",
    ),
    member(
      id("e", 6),
      family,
      {
        ...LESSON,
        title: "Water-polo",
        repeat: { ...ENDS, from: "2026-11-10", shift: 1 },
        time: on("2026-11-10"),
      },
      "2026-11-09",
    ),
  ]
  const typedFamily = (family: string) => [
    first(family),
    mark(family),
    member(
      id("e", 7),
      family,
      { title: "Match", time: on("2026-11-04") },
      NEXT_DAY,
    ),
    member(
      id("e", 8),
      family,
      {
        ...LESSON,
        title: "Water-polo",
        repeat: { ...ENDS, from: "2026-11-10" },
        time: on("2026-11-10"),
      },
      "2026-11-10",
    ),
  ]
  const MOVED_DAYS = [
    START,
    "2026-11-04 Match",
    "2026-11-10 Water-polo",
    "2026-11-17 Water-polo",
  ]

  it.each([
    ["here, with all that it has", movedFamily(HERE), [first(THERE)]],
    ["here, and both have the same", movedFamily(HERE), typedFamily(THERE)],
    [
      "in the account, with all that the device has",
      typedFamily(HERE),
      [first(THERE, MOVED)],
    ],
    [
      "in the account, and both have the same",
      typedFamily(HERE),
      movedFamily(THERE),
    ],
  ])("is one with its equal when it was moved %s", async (_, here, there) => {
    const { after, sent, result } = await join(here, there)
    expect(after.records).toHaveLength(4)
    expect(idsOf(after.records)).toContain(THERE)
    expect(daysOf(after.records)).toEqual(MOVED_DAYS)
    expect(daysOf(sent.records)).toEqual(MOVED_DAYS)
    expect(result.differences).toEqual([])
  })
})

describe("a mark that only the device has", () => {
  const mine = mark(HERE)
  const joinMarks = async (
    here: readonly LocalRecord[],
    there: readonly LocalRecord[] = [],
  ) => {
    const { after, sent, result } = await join(here, there)
    expect(idsOf(sent.records, "dateMark")).toEqual(
      idsOf(after.records, "dateMark"),
    )
    return { marks: idsOf(after.records, "dateMark"), sheet: result.sheet }
  }

  it.each([
    ["the first series", event(HERE, SERIES)],
    ["a later series", member(THERE, HERE, { repeat: RULE })],
    ["a changed date", member(THERE, HERE)],
  ])("goes to an account that has %s", async (_, one) => {
    const { marks, sheet } = await joinMarks([mine], [one])
    expect(marks).toEqual([mine.record])
    expect(sheet).toBeNull()
  })
  it("goes to the account with the changed date that names its family", async () => {
    const { marks } = await joinMarks([mine, member(THERE, HERE)])
    expect(marks).toEqual([mine.record])
  })
  it("goes away, without a question, when its family has no event left", async () => {
    const other = event(THERE, SERIES)
    for (const there of [[], [other], [other, mark(THERE)]]) {
      const { marks, sheet } = await joinMarks([mine], there)
      expect(marks).toEqual(idsOf(there, "dateMark"))
      expect(sheet).toBeNull()
    }
  })
  it("does not show a date again that the next device had deleted", async () => {
    const { sent } = await join([mark(HERE, DAY, false)], [])
    expect(sent.records).toEqual([])
    const { after } = await join([event(HERE, SERIES), mine], sent.records)
    const [kept] = after.records.filter(({ kind }) => kind === "dateMark")
    expect(kept?.fields.hidden).toBe(true)
  })
  it("stays when this version cannot read all of it", async () => {
    const fields = { ...mine.fields, invented: "?" }
    const { marks } = await joinMarks([{ ...mine, fields }])
    expect(marks).toEqual([mine.record])
  })
  it("stays when the account has it too", async () => {
    const { marks } = await joinMarks([mine], [mine])
    expect(marks).toEqual([mine.record])
  })
})

// A title of spaces says nothing to the student, so the screen has no name to show.
it.each(["", "  "])(
  "a date has no name when the title is %j",
  async (title) => {
    const blank = event(HERE, { ...SERIES, title })
    const { result } = await join(
      [blank, mark(HERE)],
      [blank, mark(HERE, DAY, false)],
    )
    expect(result.differences).toMatchObject([
      { kind: "dateMark", field: "hidden", name: null },
    ])
  },
)

// --- At random ----------------------------------------------------------------

/** What is wrong once this device joined, and once it joined again. */
async function findProblems(pair: FamilyPair, run?: Compare) {
  const compared = await join(pair.here, pair.there, run && { run })
  const { after, sent, result } = compared
  const { problems, found } = judgeJoining(pair, after.records)
  const others = [
    ...listUnlike(compared).map((one) => `only on one side: ${one}`),
    result.sheet === null ||
      (result.sheet.onDevice.personalEvents === countEvents(pair.here) &&
        result.sheet.inAccount.personalEvents === countEvents(pair.there)) ||
      `the sheet counts ${JSON.stringify(result.sheet)}`,
  ]
  // Everything is in the account by now, and the device joins it again.
  const twice = await join(after.records, itemsOf(sent.records), run && { run })
  const isSameTwice =
    twice.after.queue.length === 0 &&
    twice.result.differences.length === 0 &&
    JSON.stringify(idsOf(twice.after.records)) ===
      JSON.stringify(idsOf(after.records))
  others.push(isSameTwice || "a second joining changes something")
  return {
    found,
    problems: [
      ...problems,
      ...others.flatMap((one) => (one === true ? [] : one)),
    ],
  }
}

/** More of them: SEEDS=20000 FIRST_SEED=1000. */
const SEEDS = Number(process.env["SEEDS"] ?? 1500)
const FIRST_SEED = Number(process.env["FIRST_SEED"] ?? 1)

it("loses and invents no date, for random families on both sides", async () => {
  const met = { members: 0, pairs: 0, back: 0, moved: 0 }
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed += 1) {
    const { problems, found } = await findProblems(createFamilies(seed))
    expect({ seed, problems }).toEqual({ seed, problems: [] })
    met.members += found.metMembers
    met.back += found.back
    met.moved += found.moved
    if (found.met > 0) met.pairs += 1
  }
  // The pairs are not all of families that have nothing in common.
  expect(met.pairs).toBeGreaterThan(SEEDS / 5)
  expect(met.members).toBeGreaterThan(SEEDS / 5)
  expect(met.back).toBeGreaterThan(SEEDS / 20)
  expect(met.moved).toBeGreaterThan(SEEDS / 20)
}, 120_000)

// This one needs no judge: a series that was moved as a whole shows the same calendar as
// one typed on those days, so nothing that the student sees may depend on it.
it("gives the same calendar when the series had other days at first", async () => {
  const see = async ({ here, there }: FamilyPair) => {
    const { after, sent, result } = await join(here, there)
    const [onDevice, inAccount] = [after.records, sent.records].map((records) =>
      listDates(itemsOf(records))
        .map(({ event: one, startsAt }) => `${one} ${startsAt}`)
        .toSorted(),
    )
    const { sheet, differences } = result
    return { onDevice, inAccount, sheet, differences }
  }
  let count = 0
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed += 1) {
    const pair = createFamilies(seed)
    // A family that both know has its names already.
    if (!haveNoFamilyInCommon(pair)) continue
    count += 1
    const days = [1, 2, 7, -1, -2][seed % 5] ?? 1
    const other = { ...pair, here: nameEarlier(pair.here, days) }
    expect({ seed, ...(await see(other)) }).toEqual({
      seed,
      ...(await see(pair)),
    })
  }
  expect(count).toBeGreaterThan(SEEDS / 2)
}, 120_000)

const EVENTS = "src/sync/comparison/events.ts"
const FAMILIES = "src/sync/comparison/families.ts"
const COMPARE = "src/sync/comparison/compare.ts"
const PUT_EVENT = "      plan.put({ ...item, fields })\n      continue\n"
const BUGS: readonly Bug[] = [
  {
    name: "ruleNotCompared",
    what: "a series and an event without a rule are one",
    patches: [[EVENTS, "    toOrdered(repeat ?? null),\n", ""]],
  },
  {
    name: "memberIsOrdinary",
    what: "a changed date meets like an ordinary event",
    patches: [[EVENTS, "hasRule(item) || isMember(item) ?", "hasRule(item) ?"]],
  },
  {
    name: "familyMetTwice",
    what: "a series takes the name of another one, and its account has a part of it",
    patches: [
      [
        EVENTS,
        "knownElsewhere[side].has(family) ? null : getFirstKey(item)",
        "getFirstKey(item)",
      ],
    ],
  },
  {
    name: "backStaysTwo",
    what: "only a series that names no family begins one",
    patches: [
      [
        FAMILIES,
        "    const { event, day } = start\n",
        "    const { event, day } = start\n    if (isMember(item)) continue\n",
      ],
    ],
  },
  {
    name: "movedStaysTwo",
    what: "a series moved to its days is not the one that was typed on them",
    patches: [[EVENTS, "{ ...repeat, shift: 0 }", "repeat"]],
  },
  {
    name: "recordNamesFamily",
    what: "the id of the series that came back is taken for the name of its family",
    patches: [[EVENTS, "began.account.get(met) ?? met", "met"]],
  },
  {
    name: "daysNotMoved",
    what: "the names of the dates stay on the days of the device",
    patches: [
      [
        EVENTS,
        "families.set(family, { event, days })",
        "families.set(family, { event, days: days * 0 })",
      ],
    ],
  },
  {
    name: "laterShiftKept",
    what: "a later series has a new name, and the days of the old one",
    patches: [[FAMILIES, "shift: shift - days", "shift"]],
  },
  {
    name: "ownPlaceKept",
    what: "a series that came back says its old place in the family of the account",
    patches: [[EVENTS, '.filter(([name]) => name !== "partOf")', ""]],
  },
  {
    name: "membersStayTwo",
    what: "the same changed date of two families that met stays twice",
    patches: [[EVENTS, "new Map([...firsts, ...members])", "new Map(firsts)"]],
  },
  {
    name: "oldFamilyNamed",
    what: "a changed date still names the family of the device",
    patches: [[FAMILIES, PUT_EVENT, "      continue\n"]],
  },
  {
    name: "marksLeftBehind",
    what: "a mark still names the family of the device",
    patches: [
      [
        FAMILIES,
        "    plan.remove(keyOf(item))\n    plan.put(",
        "    if (item.kind === MARK) continue\n    plan.remove(keyOf(item))\n    plan.put(",
      ],
    ],
  },
  {
    name: "allLonelyMarksStay",
    what: "a mark whose family has no event left goes to the account",
    patches: [[COMPARE, "  dropLostMarks(plan, account)\n", ""]],
  },
  {
    name: "markIdKept",
    what: "a mark names the family of the account, under its old id",
    patches: [
      [
        FAMILIES,
        "record: getMarkId(fields) ?? item.record",
        "record: item.record",
      ],
    ],
  },
].map((bug) => ({ ...bug, research: [] }) as unknown as Bug)

it.each(BUGS)("finds $name: $what", async (bug) => {
  const { plugin, check } = plant(bug)
  const { module } = await runnerImport<typeof import("../simulator/engine")>(
    `${import.meta.dirname}/../simulator/engine.ts`,
    { configFile: false, logLevel: "error", plugins: [plugin] },
  )
  check()
  const seeds = Array.from({ length: 300 }, (_, seed) => seed + 1)
  const isFound = async (seed: number) =>
    (await findProblems(createFamilies(seed), module.compare)).problems.length >
    0
  let found: number | null = null
  for (const seed of seeds)
    if (found === null && (await isFound(seed))) found = seed
  expect(found).not.toBeNull()
})
