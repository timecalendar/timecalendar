import { describe, expect, it } from "vitest"
import {
  type DateMark,
  datesBetween,
  type EventFormValues,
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
  type Weekday,
} from "../../src/events"
import type {
  AnyChange,
  AnyRecord,
  Change,
  Fields,
  LocalRecord,
} from "../../src/sync/contract"
import { getDerivedId } from "../../src/sync/engine"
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

/** The form of a practice, opened at this time, once the student typed in it. */
const formOf = (
  time: Pick<EventFormValues, "startsAt" | "endsAt">,
  typed: Partial<EventFormValues> = {},
) => {
  const { title, color, location } = PRACTICE
  const opened = { title, color, location, description: "", ...time }
  return { opened, saved: { ...opened, ...typed }, zone: "Europe/Paris" }
}

/** A practice of October, at 18:30 in Paris. */
const practiceOn = (day: number, hours = 1.5) => {
  const startsAt = new Date(Date.UTC(2026, 9, day, 16, 30))
  return { startsAt, endsAt: new Date(startsAt.getTime() + hours * 3_600_000) }
}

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
  const open = { event: EVENT, day: "2026-10-15" }
  const moved = {
    letter: "b",
    at: AT,
    writes: edited(
      content,
      open,
      {
        do: "change",
        form: formOf(practiceOn(15), practiceOn(16)),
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
        {
          do: "change",
          form: formOf(practiceOn(15), { location: "Salle B" }),
        },
        "all",
      ),
    }
    const forOne = {
      letter: "c",
      at: AT,
      writes: edited(
        both,
        { event: CHANGED, day: OCTOBER_22.day },
        { do: "change", form: formOf(practiceOn(22), { location: "Stade" }) },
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
          { do: "change", form: formOf(practiceOn(8)), repeat: null },
          "following",
        ),
      },
      {
        letter: "c",
        at: MEANWHILE,
        writes: edited(
          content,
          { event: EVENT, day: RULE.from },
          {
            do: "change",
            form: formOf(practiceOn(8), { location: "Salle B" }),
          },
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
    const change = (
      letter: string,
      at: string,
      texts: Partial<EventFormValues>,
    ) => ({
      letter,
      at,
      writes: edited(
        content,
        { event: EVENT, day: OCTOBER_22.day },
        { do: "change", form: formOf(practiceOn(22), texts) },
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

const PART_A = id("b", 90)
const PART_B = id("c", 90)
const at = (day: number) => ({
  startsAt: practiceOn(day).startsAt.toISOString(),
  endsAt: practiceOn(day).endsAt.toISOString(),
})
const ruleFrom = (from: string, weekdays: number[]) => ({
  ...RULE,
  from,
  weekdays,
  until: "2026-10-19",
})
const partFrom12 = (record: string, location: string, weekdays: number[]) =>
  item(kind, record, {
    ...PRACTICE,
    location,
    time: at(12),
    repeat: ruleFrom("2026-10-12", weekdays),
    partOf: { event: EVENT, day: "2026-10-12" },
  })
const change = (
  typed: Partial<EventFormValues>,
  day: number,
): Extract<SeriesEdit, { do: "change" }> => ({
  do: "change",
  form: formOf(practiceOn(day), typed),
})
const DELETE: SeriesEdit = { do: "delete" }

// Mondays and Thursdays, and each device started its own part on the 12th.
const cutTwice = [
  item(kind, EVENT, {
    ...PRACTICE,
    time: at(5),
    repeat: ruleFrom("2026-10-05", [1, 4]),
  }),
  partFrom12(PART_A, "Salle A", [1, 4]),
  partFrom12(PART_B, "Salle B", [1, 4]),
]
// One device moved the first series to the 12th, where the other started a part.
const first = item(kind, EVENT, {
  ...PRACTICE,
  time: at(12),
  repeat: ruleFrom("2026-10-12", [1, 5]),
})
const moved = [first, partFrom12(PART_A, "Salle A", [1, 4])]
const PART = [
  "10-12 18:30 Basket, Salle A",
  "10-15 18:30 Basket, Salle A",
  "10-19 18:30 Basket, Salle A",
]

type Edit = {
  event: string
  day: number
  edit: SeriesEdit
  answer: SeriesAnswer
  /** What this device had received. */
  from?: LocalRecord[]
}
const CASES: {
  name: string
  records: LocalRecord[]
  edits: Edit[]
  now: string[]
}[] = [
  {
    name: "each part is deleted on one device, and nothing comes back",
    records: cutTwice,
    edits: [
      { event: PART_A, day: 12, edit: DELETE, answer: "all" },
      { event: PART_B, day: 12, edit: DELETE, answer: "all" },
    ],
    now: ["10-05 18:30 Basket, Gymnase", "10-08 18:30 Basket, Gymnase"],
  },
  {
    name: "each device removes another date of the first series",
    records: moved,
    edits: [
      { event: EVENT, day: 16, edit: DELETE, answer: "this" },
      { event: EVENT, day: 19, edit: DELETE, answer: "this" },
    ],
    now: ["10-12 18:30 Basket, Gymnase", ...PART],
  },
  {
    name: "a device that did not have the part yet removes a date",
    records: moved,
    edits: [
      {
        event: EVENT,
        day: 16,
        edit: change({ title: "Match" }, 16),
        answer: "this",
      },
      { event: EVENT, day: 19, edit: DELETE, answer: "this", from: [first] },
    ],
    now: ["10-12 18:30 Basket, Gymnase", "10-16 18:30 Match, Gymnase", ...PART],
  },
  {
    name: "each part takes its own title, and one is the first series",
    records: moved,
    edits: [
      {
        event: EVENT,
        day: 12,
        edit: change({ title: "Volley" }, 12),
        answer: "all",
      },
      {
        event: PART_A,
        day: 15,
        edit: {
          ...change({ title: "Handball" }, 15),
          repeat: { until: "2026-10-26" },
        },
        answer: "all",
      },
    ],
    now: [
      "10-12 18:30 Volley, Gymnase",
      "10-16 18:30 Volley, Gymnase",
      "10-19 18:30 Volley, Gymnase",
      "10-12 18:30 Handball, Salle A",
      "10-15 18:30 Handball, Salle A",
      "10-19 18:30 Handball, Salle A",
      "10-22 18:30 Handball, Salle A",
      "10-26 18:30 Handball, Salle A",
    ],
  },
]

describe("a new rule that starts on an earlier day, and another device", () => {
  const series = item(kind, EVENT, PRACTICE)
  const content = contentOf([series])
  const october = (day: number) => ({ event: EVENT, day: `2026-10-${day}` })
  const gym = ["10-08 18:30 Basket, Gymnase"]
  const at = (location: string, ...days: number[]) =>
    days.map((day) => `10-${day} 18:30 Basket, ${location}`)
  /** Two days a week, from an earlier day than the one that is open. */
  const back = (
    day: number,
    to: number,
    weekdays: Weekday[],
    location: string,
  ): SeriesEdit => ({
    do: "change",
    form: formOf(practiceOn(day), { ...practiceOn(to), location }),
    repeat: { weekdays },
  })
  const into = (
    day: number,
    location: string,
  ): Extract<SeriesEdit, { do: "change" }> => ({
    do: "change",
    form: formOf(practiceOn(day), { location }),
  })
  /** On Thursday the 15th: Mondays and Thursdays, from Monday the 12th. */
  const earlier = {
    letter: "b",
    at: AT,
    writes: edited(
      content,
      october(15),
      back(15, 12, [1, 4], "Salle A"),
      "following",
    ),
  }

  const OTHERS: {
    name: string
    open: number
    edit: SeriesEdit
    answer: SeriesAnswer
    calendar: string[]
  }[] = [
    {
      name: "cuts on the open date: the new rule shows until the day before",
      open: 15,
      edit: into(15, "Salle B"),
      answer: "following",
      calendar: [...gym, ...at("Salle A", 12), ...at("Salle B", 15, 22, 29)],
    },
    {
      name: "cuts on a later date",
      open: 22,
      edit: into(22, "Salle B"),
      answer: "following",
      calendar: [
        ...gym,
        ...at("Salle A", 12, 15, 19),
        ...at("Salle B", 22, 29),
      ],
    },
    {
      name: "starts on another earlier day",
      open: 15,
      edit: back(15, 13, [2, 4], "Salle B"),
      answer: "following",
      calendar: [
        ...gym,
        ...at("Salle A", 12),
        ...at("Salle B", 13, 15, 20, 22, 27, 29),
      ],
    },
    {
      name: "starts on the same earlier day: both show",
      open: 15,
      edit: back(15, 12, [1, 4], "Salle B"),
      answer: "following",
      calendar: [
        ...gym,
        ...[12, 15, 19, 22, 26, 29].flatMap((day) => [
          ...at("Salle A", day),
          ...at("Salle B", day),
        ]),
      ],
    },
    {
      name: "starts from a later date on a day after the open one",
      open: 22,
      edit: back(22, 19, [1, 4], "Salle B"),
      answer: "following",
      calendar: [
        ...gym,
        ...at("Salle A", 12, 15),
        ...at("Salle B", 19, 22, 26, 29),
      ],
    },
    {
      name: "changes the open date alone",
      open: 15,
      edit: into(15, "Salle B"),
      answer: "this",
      calendar: [
        ...gym,
        ...at("Salle A", 12),
        ...at("Salle B", 15),
        ...at("Salle A", 19, 22, 26, 29),
      ],
    },
    {
      name: "deletes the open date alone",
      open: 15,
      edit: { do: "delete" },
      answer: "this",
      calendar: [...gym, ...at("Salle A", 12, 19, 22, 26, 29)],
    },
    {
      name: "deletes the following ones",
      open: 15,
      edit: { do: "delete" },
      answer: "following",
      calendar: [...gym, ...at("Salle A", 12, 15, 19, 22, 26, 29)],
    },
    {
      name: "deletes the series",
      open: 15,
      edit: { do: "delete" },
      answer: "all",
      calendar: at("Salle A", 12, 15, 19, 22, 26, 29),
    },
    {
      name: "changes the whole series",
      open: 15,
      edit: into(15, "Salle B"),
      answer: "all",
      calendar: [
        "10-08 18:30 Basket, Salle B",
        ...at("Salle A", 12, 15, 19, 22, 26, 29),
      ],
    },
  ]
  const CASES = OTHERS.flatMap(({ name, open, edit, answer, calendar }) => {
    const writes = edited(content, october(open), edit, answer, "c")
    return inBothOrders(earlier, { letter: "c", at: MEANWHILE, writes }).map(
      (order) => ({ ...order, name: `${name}, ${order.name}`, calendar }),
    )
  })

  it.each(CASES)("that $name", ({ edits, calendar }) => {
    expect(calendarOf(receiveInTurn([series], edits)).toSorted()).toEqual(
      calendar,
    )
  })

  describe("on the first date of a part", () => {
    const PART = id("a", 1)
    const records = [
      series,
      item(kind, PART, {
        ...PRACTICE,
        time: plain(practiceOn(22)),
        repeat: { ...RULE, from: "2026-10-22" },
        partOf: OCTOBER_22,
      }),
    ]
    const both = contentOf(records)
    const open = { event: PART, day: OCTOBER_22.day }
    /** On Thursday the 22nd: Mondays and Thursdays, from Monday the 19th. */
    const sooner = (when: string) => ({
      letter: "b",
      at: when,
      writes: edited(both, open, back(22, 19, [1, 4], "Salle A"), "all"),
    })
    const other = (letter: string, writes: SeriesWrite[], when = AT) => ({
      letter,
      at: when,
      writes,
    })

    it.each(
      inBothOrders(
        sooner(AT),
        other(
          "c",
          // Also a new end: on the last date of this part, only a new rule can cut.
          edited(
            both,
            october(15),
            { ...into(15, "Salle B"), repeat: { until: "2026-10-24" } },
            "following",
            "c",
          ),
        ),
      ),
    )("starts after a cut of the part before it: $name", ({ edits }) => {
      expect(calendarOf(receiveInTurn(records, edits))).toEqual([
        ...gym,
        ...at("Salle B", 15),
        ...at("Salle A", 19, 22, 26, 29),
      ])
    })

    it.each(
      inBothOrders(
        sooner(AT),
        other("c", edited(both, open, { do: "delete" }, "this", "c")),
      ),
    )("starts on it once its old day is deleted: $name", ({ edits }) => {
      expect(calendarOf(receiveInTurn(records, edits))).toEqual([
        ...gym,
        ...at("Gymnase", 15),
        ...at("Salle A", 19, 26, 29),
      ])
    })

    const untilThe24th = edited(
      both,
      open,
      {
        do: "change",
        form: formOf(practiceOn(22)),
        repeat: { until: "2026-10-24" },
      },
      "all",
      "c",
    )

    it.each(inBothOrders(sooner(MEANWHILE), other("c", untilThe24th)))(
      "keeps the rule that was typed last, here the new one: $name",
      ({ edits }) => {
        expect(calendarOf(receiveInTurn(records, edits))).toEqual([
          ...gym,
          ...at("Gymnase", 15),
          ...at("Salle A", 19, 22, 26, 29),
        ])
      },
    )

    it.each(inBothOrders(sooner(AT), other("c", untilThe24th, MEANWHILE)))(
      "keeps the rule that was typed last, here the other end: $name",
      ({ edits }) => {
        expect(calendarOf(receiveInTurn(records, edits))).toEqual([
          ...gym,
          ...at("Gymnase", 15),
          ...at("Salle A", 22),
        ])
      },
    )
  })
})

describe("two devices that change a series with two parts of the same day", () => {
  it.each(CASES)("$name", ({ records, edits, now }) => {
    const [one, two] = edits.map(({ event, day, edit, answer, from }, rank) => {
      const letter = rank === 0 ? "b" : "c"
      const open = { event, day: `2026-10-${day}` }
      const content = contentOf(from ?? records)
      return {
        letter,
        at: rank === 0 ? AT : MEANWHILE,
        writes: edited(content, open, edit, answer, letter),
      }
    }) as [Sent, Sent]
    for (const { edits: sent } of inBothOrders(one, two))
      expect(calendarOf(receiveInTurn(records, sent)).toSorted()).toEqual(
        now.toSorted(),
      )
  })

  // The part that leaves ends the day before a later one, and nobody typed this end.
  it.each(["first", "last"])(
    "keeps a rule typed on one device while the part leaves on the other, typed %s",
    (turn) => {
      const later = item(kind, id("d", 90), {
        ...PRACTICE,
        title: "Match",
        time: at(19),
        repeat: { ...RULE, from: "2026-10-19", until: "2026-10-19" },
        partOf: { event: EVENT, day: "2026-10-19" },
      })
      const records = [...cutTwice, later]
      const content = contentOf(records)
      const typed = {
        letter: "b",
        at: turn === "first" ? AT : MEANWHILE,
        writes: edited(
          content,
          { event: PART_A, day: "2026-10-12" },
          { ...change({}, 12), repeat: { weekdays: [1, 3] } },
          "all",
        ),
      }
      const removed = {
        letter: "c",
        at: turn === "first" ? MEANWHILE : AT,
        writes: edited(
          content,
          { event: PART_A, day: "2026-10-12" },
          DELETE,
          "this",
          "c",
        ),
      }
      for (const { edits } of inBothOrders(typed, removed))
        expect(calendarOf(receiveInTurn(records, edits)).toSorted()).toEqual([
          "10-05 18:30 Basket, Gymnase",
          "10-08 18:30 Basket, Gymnase",
          "10-12 18:30 Basket, Salle B",
          "10-14 18:30 Basket, Salle A",
          "10-15 18:30 Basket, Salle B",
          "10-19 18:30 Match, Gymnase",
        ])
    },
  )
})

// Both make the 19th an event of its own, and a device that has not received both parts
// gives it the same id. Then the last of two notes wins: nothing else can be lost.
type Typed = Partial<EventFormValues> & { task?: string }
const TYPED: {
  name: string
  /** What the second device has. */
  parts: "one" | "both"
  typed: [Typed, Typed]
  kept: string[]
}[] = [
  {
    name: "a note, and a place on the device that has one part",
    parts: "one",
    typed: [{ description: "Finale" }, { location: "Stade" }],
    kept: ["Finale"],
  },
  {
    name: "a place, and a note on the device that has one part",
    parts: "one",
    typed: [{ location: "Stade" }, { description: "Finale" }],
    kept: ["Finale"],
  },
  {
    name: "a task on each",
    parts: "one",
    typed: [{ task: "Ballon" }, { task: "Gourde" }],
    kept: ["Ballon", "Gourde"],
  },
  {
    name: "a note on each, once both have received both parts",
    parts: "both",
    typed: [{ description: "Finale" }, { description: "Photo" }],
    kept: ["Finale", "Photo"],
  },
]

describe("two devices that each type something on the same day of two parts", () => {
  const onePart = [
    item(kind, EVENT, {
      ...PRACTICE,
      time: at(5),
      repeat: { ...ruleFrom("2026-10-05", [1, 4]), until: "2026-10-11" },
    }),
    partFrom12(PART_A, "Salle A", [1, 4]),
  ]
  const type = (
    letter: string,
    [records, event]: [LocalRecord[], string],
    { task, ...texts }: Typed,
  ): Sent => {
    const open = { event, day: "2026-10-19" }
    const edit = task ? ({ do: "own" } as const) : change(texts, 19)
    const writes = edited(contentOf(records), open, edit, "this", letter)
    const made = writes.find(
      (write) => write.do === "create" && write.kind === "personalEvent",
    )
    if (!made) throw new Error("The date has no event of its own")
    const fields = {
      ...VITALE,
      text: task,
      owner: { personalEvent: made.record },
    }
    const record = id(letter, 50)
    if (task)
      writes.push({
        do: "create",
        kind: "task",
        record,
        by: "student",
        fields: fields as unknown as Omit<SeriesTask, "id">,
      })
    return { letter, at: letter === "b" ? AT : MEANWHILE, writes }
  }
  /** The notes and the tasks of the dates that show. */
  const typedIn = (records: AnyRecord[]) => {
    const content = contentOf(records)
    const range = { from: new Date("2026-10-01"), to: new Date("2026-12-15") }
    const shown = datesBetween(content, range, intlClock)
    const events = new Set(shown.map(({ event }) => event))
    return [...events]
      .flatMap(({ id: event, description }) => [
        ...(description ? [description] : []),
        ...content.tasks.flatMap(({ owner, text }) =>
          "personalEvent" in owner && owner.personalEvent === event
            ? [text]
            : [],
        ),
      ])
      .toSorted()
  }
  const seen = { both: moved, one: onePart }

  it.each(TYPED)("keeps $name", ({ parts, typed, kept }) => {
    const one = type("b", [moved, EVENT], typed[0])
    const two = type("c", [seen[parts], PART_A], typed[1])
    for (const { edits } of inBothOrders(one, two))
      expect(typedIn(receiveInTurn(moved, edits))).toEqual(kept)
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
        form: formOf(practiceOn(15), { title: "Match" }),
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
    const time = (day: number) => practiceOn(day, 2)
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
        { do: "change", form: formOf(time(23), time(24)) },
        "this",
      ),
      leaveOut,
    )
    const inAccount = write(
      moved,
      edited(
        contentOf(moved),
        { event: EVENT, day: "2026-10-08" },
        { do: "change", form: formOf(time(8)), repeat: { weekdays: [4] } },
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
          form: formOf(time(24)),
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
