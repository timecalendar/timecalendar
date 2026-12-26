import { describe, expect, it } from "vitest"
import type { Fields, LocalRecord } from "../../../src/sync/contract"
import { keyOfDate } from "./calendar"
import type { Met } from "./calendarEnd"
import type { Did, Log } from "./calendarJudge"
import { type Records, screenOf } from "./calendarStep"
import { checkTexts } from "./calendarTexts"

// The scripts show that the judge of the calendar finds the planted bugs. Here, what it
// accepts by a name of `design.md`, and refuses when one fact of it is missing.

const FIRST = "2026-10-08"
const DAY_BEFORE_SECOND = "2026-10-14"
const LAST = "2026-10-21"

const RULE = {
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  zone: "Europe/Paris",
}

type Item = Pick<LocalRecord, "kind" | "record"> & { fields: Fields }
const recordsOf = (...items: Item[]): Records =>
  new Map(
    items.map((item) => [`${item.kind}/${item.record}`, item as LocalRecord]),
  )

/** Every Thursday until this day, or one date. */
const club = (until: string | null, title = "Club"): Item => ({
  kind: "personalEvent",
  record: "club",
  fields: {
    title,
    time: {
      startsAt: `${FIRST}T16:00:00.000Z`,
      endsAt: `${FIRST}T17:30:00.000Z`,
    },
    location: null,
    description: null,
    exam: null,
    partOf: null,
    repeat: until && { ...RULE, from: FIRST, until },
  },
})
const hidden: Item = {
  kind: "dateMark",
  record: "mark",
  fields: { date: { event: "club", day: FIRST }, hidden: true },
}
const racket: Item = {
  kind: "task",
  record: "task",
  fields: { text: "Racket", owner: { personalEvent: "club" } },
}

/** One date, the second Thursday or another day of that week: a part of the club. */
const part = (title: string, day = "2026-10-15"): Item => {
  const { fields } = club(LAST, title)
  return {
    kind: "personalEvent",
    record: "part",
    fields: {
      ...fields,
      time: {
        startsAt: `${day}T16:00:00.000Z`,
        endsAt: `${day}T17:30:00.000Z`,
      },
      partOf: { event: "club", day },
      repeat: { ...RULE, from: day, until: LAST },
    },
  }
}

type Step = {
  device: number
  seen: number[]
  before: Records
  after: Records
  did?: Did
}
function read(steps: readonly Step[], end: Records) {
  const logs = steps.map(({ device, seen, before, after, did }, id): Log => {
    const [was, is] = [screenOf(before), screenOf(after)]
    return {
      id,
      device,
      did: did ?? { do: "other" },
      seen: new Set(seen),
      before: was,
      after: is,
      open: was.calendar.dates[0] ?? null,
    }
  })
  const met: Met = new Map()
  const devices = [0, 1, 2].map((id) => ({ id, records: end, offers: [] }))
  const story = {
    logs,
    forgotten: 0,
    contested: new Set<number>(),
    wasFull: false,
  }
  const { faults } = checkTexts(story, devices, keyOfDate, met)
  return { faults, met: [...met.keys()] }
}

const open = { event: "club", day: FIRST }

describe("a task on a date that nobody shows", () => {
  const all = recordsOf(club("2026-11-05"))
  const tellWith = (third: Pick<Step, "device" | "seen">) =>
    read(
      [
        { device: 0, seen: [], before: all, after: recordsOf(club(null)) },
        {
          device: 0,
          seen: [0],
          before: recordsOf(club(null)),
          after: recordsOf(club(null), racket),
          did: {
            do: "edit",
            open: { event: "club", day: null },
            answer: "this",
            edit: { do: "own" },
            task: "Racket",
          },
        },
        {
          device: 1,
          seen: [],
          before: all,
          after: recordsOf(club("2026-11-05"), hidden),
        },
        {
          ...third,
          before: all,
          after: recordsOf(club(DAY_BEFORE_SECOND)),
        },
      ],
      recordsOf(club(DAY_BEFORE_SECOND), hidden, racket),
    )

  it("accepts it when a third device gave the event its rule again", () =>
    expect(tellWith({ device: 2, seen: [] })).toEqual({
      faults: [],
      met: ["taskHidden"],
    }))
  it("refuses it with two devices", () =>
    expect(tellWith({ device: 1, seen: [2] }).faults).toEqual([
      '"Racket", typed by 1 in text, shows nowhere',
      ...[0, 1, 2].map(() => "task/task shows nowhere, on club"),
    ]))
  it("refuses it when the third one had the task on its screen", () =>
    expect(tellWith({ device: 2, seen: [0, 1] }).faults).not.toEqual([]))
})

describe("a title on a series that nobody shows", () => {
  const [before, after] = [
    recordsOf(club(DAY_BEFORE_SECOND)),
    recordsOf(club(DAY_BEFORE_SECOND, "Judo")),
  ]
  const { opened, saved } = {
    opened: formOf("Club"),
    saved: formOf("Judo"),
  }
  const typing = {
    device: 0,
    before,
    after,
    did: {
      do: "edit",
      open,
      answer: "all",
      edit: { do: "change", form: { opened, saved } },
      task: null,
    } satisfies Did,
  }
  const hiding = {
    device: 1,
    before,
    after: recordsOf(club(DAY_BEFORE_SECOND), hidden),
  }
  const end = recordsOf(club(DAY_BEFORE_SECOND, "Judo"), hidden)
  const lost = ['"Judo", typed by 0 in title, shows nowhere']

  it("accepts it when another device took the date away unseen", () =>
    expect(
      read(
        [
          { ...typing, seen: [] },
          { ...hiding, seen: [] },
        ],
        end,
      ),
    ).toEqual({ faults: [], met: ["hiddenMeanwhile"] }))
  it("refuses it when no student took the date away", () =>
    expect(read([{ ...typing, seen: [] }], end).faults).toEqual(lost))
  it("refuses it when the date was away already", () =>
    expect(
      read(
        [
          { ...typing, before: hiding.after, after: end, seen: [1] },
          { ...hiding, seen: [] },
        ],
        end,
      ).faults,
    ).toEqual(lost))
})

describe("a title on an event that shows once, and repeats elsewhere", () => {
  const own: Item = {
    ...club(null),
    record: "own",
    fields: { ...club(null).fields, partOf: { event: "club", day: FIRST } },
  }
  const once = recordsOf(club(null))
  const ruled = recordsOf(club(DAY_BEFORE_SECOND))
  const end = recordsOf(club(DAY_BEFORE_SECOND, "Judo"), own)
  const typing = {
    device: 0,
    before: once,
    after: recordsOf(club(null, "Judo")),
    did: {
      do: "edit",
      open: { event: "club", day: null },
      answer: "this",
      edit: {
        do: "change",
        form: { opened: formOf("Club"), saved: formOf("Judo") },
      },
      task: null,
    } satisfies Did,
  }
  const ruling = { device: 1, before: once, after: ruled }
  const making = {
    device: 1,
    before: ruled,
    after: recordsOf(club(DAY_BEFORE_SECOND), own),
  }
  const lost = ['"Judo", typed by 0 in title, shows nowhere']
  const steps = [
    { ...typing, seen: [] },
    { ...ruling, seen: [] },
    { ...making, seen: [1] },
  ]

  it("accepts it when the date became an event of its own unseen", () =>
    expect(read(steps, end)).toEqual({ faults: [], met: ["typedOnce"] }))
  it("accepts it when an edit removed the last of it since", () => {
    const removing = { device: 1, seen: [0, 1, 2], before: end }
    expect(
      read([...steps, { ...removing, after: recordsOf(own) }], recordsOf(own)),
    ).toEqual({ faults: [], met: ["typedOnce"] })
  })
  it("refuses it when the student had seen the rule", () =>
    expect(
      read([{ ...typing, seen: [1] }, ...steps.slice(1)], end).faults,
    ).toEqual(lost))
  it("refuses it when the event of that date is a copy without the title", () =>
    expect(
      read([...steps.slice(0, 2), { ...making, seen: [0, 1] }], end).faults,
    ).toEqual(lost))
})

it("refuses a title that left a date by itself, beside an earlier part", () => {
  const [was, typed] = [recordsOf(part("Club")), recordsOf(part("Judo"))]
  const saturday: Item = {
    kind: "dateMark",
    record: "saturday",
    fields: { date: { event: "club", day: "2026-10-17" }, hidden: true },
  }
  const steps: Step[] = [
    {
      device: 0,
      seen: [],
      before: was,
      after: typed,
      did: {
        do: "edit",
        open: { event: "part", day: "2026-10-15" },
        answer: "all",
        edit: {
          do: "change",
          form: { opened: formOf("Club"), saved: formOf("Judo") },
        },
        task: null,
      },
    },
    {
      device: 1,
      seen: [],
      before: was,
      after: recordsOf(club(DAY_BEFORE_SECOND), part("Club"), saturday),
    },
  ]
  const { faults } = read(
    steps,
    recordsOf(club(DAY_BEFORE_SECOND), part("Judo", "2026-10-17"), saturday),
  )
  expect(faults).toEqual(['"Judo", typed by 0 in title, shows nowhere'])
})

describe("a title that an undo elsewhere wrote over", () => {
  const [was, typed] = [
    recordsOf(club(null, "Judo")),
    recordsOf(club(null, "Yoga")),
  ]
  const steps = [
    {
      device: 0,
      seen: [],
      before: was,
      after: typed,
      did: {
        do: "edit",
        open: { event: "club", day: null },
        answer: "this",
        edit: {
          do: "change",
          form: { opened: formOf("Judo"), saved: formOf("Yoga") },
        },
        task: null,
      } satisfies Did,
    },
    {
      device: 1,
      seen: [],
      before: was,
      after: recordsOf(club(null)),
      did: { do: "undo" } satisfies Did,
    },
  ]
  const tellAt = (title: string) =>
    read(steps, recordsOf(club(null, title))).faults

  it("accepts the title that the undo gave back", () =>
    expect(tellAt("Club")).toEqual([]))
  it("refuses another one", () =>
    expect(tellAt("Judo")).toEqual(['"Yoga", typed by 0 in title, is lost']))
})

function formOf(title: string) {
  return {
    title,
    color: "#E91E63",
    location: "",
    description: "",
    startsAt: new Date(`${FIRST}T16:00:00.000Z`),
    endsAt: new Date(`${FIRST}T17:30:00.000Z`),
  }
}
