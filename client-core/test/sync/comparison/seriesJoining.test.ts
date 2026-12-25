import { runnerImport } from "vite"
import { describe, expect, it } from "vitest"
import type { Compare, Fields, LocalRecord } from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import { DENTIST, id, stored } from "../examples/data"
import { type Bug, plant } from "../simulator/bugs"
import { account, compareWith, find, item } from "./helpers"
import {
  countEvents,
  createFamilies,
  type FamilyPair,
  listUnlike,
  judgeJoining,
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
const idsOf = (records: readonly LocalRecord[], kind = "personalEvent") =>
  records
    .filter((one) => one.kind === kind)
    .map(({ record }) => record)
    .toSorted()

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
    ["one that was moved by a day", { repeat: { ...RULE, shift: 1 } }],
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
  const items = sent.records.flatMap(({ kind, record, fields }) =>
    fields ? [{ kind, record, fields }] : [],
  )
  const twice = await join(after.records, items, run && { run })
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
  const met = { events: 0, members: 0, pairs: 0 }
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed += 1) {
    const { problems, found } = await findProblems(createFamilies(seed))
    expect({ seed, problems }).toEqual({ seed, problems: [] })
    met.events += found.met
    met.members += found.metMembers
    if (found.met > 0) met.pairs += 1
  }
  // The pairs are not all of families that have nothing in common.
  expect(met.pairs).toBeGreaterThan(SEEDS / 5)
  expect(met.members).toBeGreaterThan(SEEDS / 5)
}, 120_000)

const EVENTS = "src/sync/comparison/events.ts"
const FAMILIES = "src/sync/comparison/families.ts"
const PUT_EVENT = "      plan.put({ ...item, fields })\n      continue\n"
const BUGS: readonly Bug[] = [
  {
    name: "ruleNotCompared",
    what: "a series and an event without a rule are one",
    patches: [[EVENTS, '    toOrdered(fields["repeat"] ?? null),\n', ""]],
  },
  {
    name: "memberIsOrdinary",
    what: "a changed date meets like an ordinary event",
    patches: [[EVENTS, "isMember(item) || ", ""]],
  },
  {
    name: "familyMetTwice",
    what: "a series takes the name of another one, and its account has a part of it",
    patches: [
      [
        EVENTS,
        "isMember(item) || (hasRule(item) && namedElsewhere[side].has(item.record))",
        "isMember(item) || (hasRule(item) && namedElsewhere[side].has(''))",
      ],
    ],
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
        "    plan.remove(keyOf(item))\n",
        "    if (item.kind === MARK) continue\n    plan.remove(keyOf(item))\n",
      ],
    ],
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
