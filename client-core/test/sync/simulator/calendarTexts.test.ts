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
const nextHidden: Item = {
  kind: "dateMark",
  record: "next",
  fields: { date: { event: "club", day: "2026-10-22" }, hidden: true },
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
function read(steps: readonly Step[], end: Records, keyOf = keyOfDate) {
  const logs = steps.map(({ device, seen, before, after, did }, id): Log => {
    const [was, is] = [screenOf(before), screenOf(after)]
    return {
      id,
      device,
      did: did ?? { do: "other" },
      seen: new Set(seen),
      waits: new Set(),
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
    contested: new Map(),
    wasFull: false,
  }
  const { faults } = checkTexts(story, devices, keyOf, met)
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

  // Two devices: the first one types the task, then changes the series after its date.
  const tellCut = ({
    typedOn = null as string | null,
    cutter = 0,
    answer = "following",
    hasSeen = false,
    remover = 1,
  }) => {
    const next = part("Yoga")
    const did = (text: string | null, how: string) =>
      ({
        do: "edit",
        open: { event: "club", day: typedOn && FIRST },
        answer: how,
        edit: { do: "own" },
        task: text,
      }) as Did
    return read(
      [
        { device: 0, seen: [], before: all, after: recordsOf(club(typedOn)) },
        {
          device: 0,
          seen: [0],
          before: recordsOf(club(typedOn)),
          after: recordsOf(club(typedOn), racket),
          did: did("Racket", "this"),
        },
        {
          device: 1,
          seen: [],
          before: recordsOf(club(null)),
          after: recordsOf(club(LAST)),
        },
        {
          device: cutter,
          seen: [0, 1, 2],
          before: recordsOf(club(LAST), racket),
          after: recordsOf(club(LAST), next, racket),
          did: did(null, answer),
        },
        {
          device: remover,
          seen: hasSeen ? [0, 1, 2] : [2],
          before: recordsOf(club(LAST)),
          after: recordsOf(club(LAST), hidden),
        },
      ],
      recordsOf(club(LAST), hidden, next, racket),
    )
  }
  it("accepts it when the device that typed it cut the series after that date", () =>
    expect(tellCut({})).toEqual({ faults: [], met: ["taskHidden"] }))
  it.each([
    ["the event repeated when it was typed", { typedOn: "2026-11-05" }],
    ["another device made that cut", { cutter: 1 }],
    ["the part was not made by a choice of the next dates", { answer: "all" }],
    ["the device that deleted the date had read it", { hasSeen: true }],
    [
      "the device that typed it deleted the date",
      { hasSeen: true, remover: 0 },
    ],
  ])("refuses it when %s", (_, fact) =>
    expect(tellCut(fact).faults).toContain(
      '"Racket", typed by 1 in text, shows nowhere',
    ),
  )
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
      edit: { do: "change", form: { opened, saved, zone: "Europe/Paris" } },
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
        form: {
          opened: formOf("Club"),
          saved: formOf("Judo"),
          zone: "Europe/Paris",
        },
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

describe("a title on an event that shows once, and repeats later on that device", () => {
  const typed = recordsOf(club(null, "Judo"))
  const ruled = recordsOf(club(DAY_BEFORE_SECOND, "Judo"))
  const series = recordsOf(club(DAY_BEFORE_SECOND))
  const untitled = recordsOf(club(DAY_BEFORE_SECOND), hidden)
  const end = recordsOf(club(DAY_BEFORE_SECOND, "Judo"), hidden)
  const typing: Step = {
    device: 0,
    seen: [],
    before: recordsOf(club(null)),
    after: typed,
    did: {
      do: "edit",
      open: { event: "club", day: null },
      answer: "this",
      edit: {
        do: "change",
        form: {
          opened: formOf("Club"),
          saved: formOf("Judo"),
          zone: "Europe/Paris",
        },
      },
      task: null,
    },
  }
  const ruling: Step = { device: 0, seen: [0], before: typed, after: ruled }
  const hiding: Step = {
    device: 1,
    seen: [],
    before: series,
    after: untitled,
  }

  it("accepts it when another device took the date away unseen", () =>
    expect(read([typing, ruling, hiding], end)).toEqual({
      faults: [],
      met: ["typedOnce"],
    }))
  it("needs no excuse when the student had read the title there", () => {
    const known = { ...hiding, seen: [0, 1], before: ruled, after: end }
    expect(read([typing, ruling, known], end)).toEqual({ faults: [], met: [] })
  })
  it("refuses it when nobody took the date away", () =>
    expect(read([typing, ruling], end).faults).toEqual([
      '"Judo", typed by 0 in title, shows nowhere',
    ]))
  it("refuses it when a write took the title away", () =>
    expect(read([typing, ruling, hiding], untitled).faults).toEqual([
      '"Judo", typed by 0 in title, is lost',
    ]))
})

/** A new title, typed on the first device. */
const typing = (
  before: Records,
  after: Records,
  [opened, saved]: readonly [string, string],
): Omit<Step, "seen"> => ({
  device: 0,
  before,
  after,
  did: {
    do: "edit",
    open,
    answer: "following",
    edit: {
      do: "change",
      form: {
        opened: formOf(opened),
        saved: formOf(saved),
        zone: "Europe/Paris",
      },
    },
    task: null,
  },
})

describe("a title typed with Jamais on an event that repeats again", () => {
  const once = recordsOf(club(null, "Judo"))
  const again = recordsOf(club(LAST, "Judo"))
  const left = recordsOf(club(LAST, "Judo"), hidden)
  const own: Item = {
    ...part("Club"),
    record: "own",
    fields: { ...part("Club").fields, repeat: null },
  }
  const steps: Step[] = [
    {
      ...typing(recordsOf(club(LAST)), once, ["Club", "Judo"]),
      seen: [],
    },
    { device: 0, before: once, after: again, seen: [0] },
    {
      device: 0,
      before: again,
      after: left,
      seen: [0, 1],
      did: {
        do: "edit",
        open,
        answer: "this",
        edit: { do: "delete" },
        task: null,
      },
    },
  ]
  const changing: Step = {
    device: 1,
    seen: [],
    before: recordsOf(club(LAST)),
    after: recordsOf(club(LAST), own),
    did: {
      do: "edit",
      open: { event: "club", day: "2026-10-15" },
      answer: "this",
      edit: { do: "own" },
      task: null,
    },
  }
  // The event names no date until it repeats: it is its first one.
  const tell = (all: readonly Step[]) =>
    read(all, recordsOf(club(LAST, "Judo"), hidden, own), (date) =>
      keyOfDate(date.date ? date : { ...date, date: open }),
    )

  it("accepts it when the last date is an event of its own elsewhere", () =>
    expect(tell([...steps, changing])).toEqual({
      faults: [],
      met: ["hiddenMeanwhile"],
    }))
  it("refuses it when nobody took the last date away", () =>
    expect(tell(steps).faults).toEqual([
      '"Judo", typed by 0 in title, shows nowhere',
    ]))
})

describe("a title for a part, whose first date has another one later", () => {
  const own = (title: string): Item => ({
    ...part(title),
    record: "own",
    fields: { ...part(title).fields, repeat: null },
  })
  const [was, end] = [recordsOf(own("Club")), recordsOf(own("Yoga"))]
  const tell = (until: string) => {
    const { fields } = part("Judo")
    const judo: Item = {
      ...part("Judo"),
      fields: { ...fields, repeat: { ...(fields.repeat as object), until } },
    }
    return read(
      [
        {
          ...typing(was, recordsOf(own("Judo"), judo), ["Club", "Judo"]),
          seen: [],
        },
        { ...typing(was, end, ["Club", "Yoga"]), device: 1, seen: [] },
      ],
      recordsOf(own("Yoga"), judo, nextHidden),
    )
  }

  it("accepts it when the part had no other date", () =>
    expect(tell(LAST)).toEqual({ faults: [], met: ["hiddenMeanwhile"] }))
  it("refuses it when the next date is away, and nobody took it", () =>
    expect(tell("2026-10-22").faults).toEqual([
      '"Judo", typed by 0 in title, shows nowhere',
    ]))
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
          form: {
            opened: formOf("Club"),
            saved: formOf("Judo"),
            zone: "Europe/Paris",
          },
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

// "Judo" comes with a new end, which gives the second Thursday. The other device gave the
// series an end of its own, which won, and types "Yoga" on the first Thursday.
describe("a title typed with a rule that lost, on a date of that rule alone", () => {
  const SECOND = "2026-10-15"
  const rest = part("Judo")
  const restHidden: Item = {
    kind: "dateMark",
    record: "rest",
    fields: { date: { event: "club", day: SECOND }, hidden: true },
  }
  const { fields } = part("Club")
  const shown: Item = {
    ...part("Club"),
    record: "own",
    fields: { ...fields, repeat: null },
  }
  const was = recordsOf(club(DAY_BEFORE_SECOND))
  const ruled = recordsOf(club("2026-10-13"))
  const tell = ({
    ruling = [{ seen: [] as number[], after: ruled }],
    shows = [] as Item[],
    until = "2026-10-13",
  }) => {
    const both = recordsOf(
      club("2026-10-13", "Judo"),
      rest,
      restHidden,
      ...shows,
    )
    const end = recordsOf(club(until, "Yoga"), rest, restHidden)
    const all = ruling.map((_, n) => n + 1)
    return read(
      [
        {
          ...typing(was, recordsOf(club(LAST, "Judo")), ["Club", "Judo"]),
          seen: [],
        },
        ...ruling.map((one) => ({
          ...typing(was, one.after, ["Club", "Club"]),
          device: 1,
          seen: one.seen,
        })),
        {
          ...typing(both, end, ["Judo", "Yoga"]),
          device: 1,
          seen: [0, ...all],
        },
      ],
      end,
    ).faults
  }
  const lost = '"Judo", typed by 0 in title, shows nowhere'

  it("accepts it when another device changed the rule unseen", () =>
    expect(tell({})).toEqual([]))
  it("refuses it when no other device changed the rule", () =>
    expect(tell({ ruling: [] })).toContain(lost))
  it("refuses it when the rule of the title won, and its date is hidden", () =>
    expect(tell({ until: LAST })).toContain(lost))
  it("refuses it when that device had seen the title", () =>
    expect(tell({ ruling: [{ seen: [0], after: ruled }] })).toContain(lost))
  it("refuses it when that device kept the rule", () =>
    expect(tell({ ruling: [{ seen: [], after: was }] })).toContain(lost))
  it("refuses it when a device that has both showed the date", () =>
    expect(tell({ shows: [shown] })).toContain(lost))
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
          form: {
            opened: formOf("Judo"),
            saved: formOf("Yoga"),
            zone: "Europe/Paris",
          },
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
