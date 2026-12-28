import { describe, expect, it } from "vitest"
import type {
  Fields,
  LocalRecord,
  OfferedText,
} from "../../../src/sync/contract"
import { keyOfDate } from "./calendar"
import { checkDates, type Met } from "./calendarEnd"
import type { Did, Log } from "./calendarJudge"
import { type Records, screenOf } from "./calendarStep"
import { checkTexts } from "./calendarTexts"
import { toText } from "./toText"

// "endedMeanwhile": an undo gives a date back, and another device had ended the series
// before it. Each time one fact is missing, the judge refuses what the devices show.

const [FIRST, SECOND, THIRD, FOURTH, LAST] = [
  "2026-10-08",
  "2026-10-15",
  "2026-10-22",
  "2026-10-29",
  "2026-11-05",
]

type Item = Pick<LocalRecord, "kind" | "record"> & { fields: Fields }
const recordsOf = (...items: Item[]): Records =>
  new Map(
    items.map((item) => [`${item.kind}/${item.record}`, item as LocalRecord]),
  )

const weekly = (from: string, until: string) => ({
  time: { startsAt: `${from}T16:00:00.000Z`, endsAt: `${from}T17:00:00.000Z` },
  location: null,
  description: null,
  exam: null,
  repeat: {
    from,
    until,
    shift: 0,
    every: 1,
    unit: "week",
    weekdays: null,
    zone: "Europe/Paris",
  },
})
const club = (until: string, title = "Club"): Item => ({
  kind: "personalEvent",
  record: "club",
  fields: { title, partOf: null, ...weekly(FIRST, until) },
})
const judo = (until: string): Item => ({
  kind: "personalEvent",
  record: "judo",
  fields: {
    title: "Judo",
    partOf: { event: "club", day: THIRD },
    ...weekly(THIRD, until),
  },
})
const hide = (day: string): Item => ({
  kind: "dateMark",
  record: `mark ${day}`,
  fields: { date: { event: "club", day }, hidden: true },
})

const form = (title: string) => ({
  title,
  color: "#E91E63",
  location: "",
  description: "",
  startsAt: new Date(`${FIRST}T16:00:00.000Z`),
  endsAt: new Date(`${FIRST}T17:00:00.000Z`),
})
const save = (title: string): Did => ({
  do: "edit",
  open: { event: "club", day: FIRST },
  answer: "all",
  edit: {
    do: "change",
    form: { opened: form("Club"), saved: form(title), zone: "Europe/Paris" },
  },
  task: null,
})
const undo: Did = { do: "undo" }
const remove = (day: string): Did => ({
  do: "edit",
  open: { event: "club", day },
  answer: "this",
  edit: { do: "delete" },
  task: null,
})
const jamais: Did = {
  do: "edit",
  open: { event: "club", day: FIRST },
  answer: "following",
  edit: {
    do: "change",
    form: { opened: form("Club"), saved: form("Club"), zone: "Europe/Paris" },
    repeat: null,
  },
  task: null,
}
const racket = (personalEvent: string): Item => ({
  kind: "task",
  record: "racket",
  fields: { text: "Racket", owner: { personalEvent } },
})
/** One date with an event of its own, on its day or moved to another one. */
const changed = (day: string, on = day): Item => {
  const { repeat: _, ...fields } = weekly(on, on)
  const partOf = { event: "club", day }
  return {
    kind: "personalEvent",
    record: `changed ${day}`,
    fields: { title: "Club", partOf, ...fields },
  }
}
const typeOn = (day: string): Extract<Did, { do: "edit" }> => ({
  do: "edit",
  open: { event: "club", day },
  answer: "this",
  edit: { do: "own" },
  task: "Racket",
})

type Step = {
  did: Did
  before: Records
  after: Records
  seen?: number[]
  /** The day of the open date. The first one when it is not said. */
  on?: string
}
/** The judge follows an event that begins to repeat, or stops: it is the first date. */
const keyOf: typeof keyOfDate = (date) =>
  keyOfDate(date).replace(/^club$/, `club ${FIRST}`)

const RULE = {
  key: "personalEvent/club",
  name: "repeat",
  values: [toText(club(LAST).fields.repeat)],
}
const TITLE = { ...RULE, name: "title", values: [toText("Yoga")] }
/** `contested`: the first steps, whose rule, or `lost`, a restore can have taken back. */
function read(
  steps: readonly Step[],
  end: Records,
  contested: readonly number[] = [],
  nameOf = keyOf,
  /** How many steps came before the last restore. */
  forgotten = contested.length,
  /** `offers`: the lines of deleted texts that the device shows. */
  { offers = [] as readonly OfferedText[], lost = RULE } = {},
) {
  const logs = steps.map(({ did, before, after, seen = [], on }, id): Log => {
    const was = screenOf(before)
    const { dates } = was.calendar
    const open =
      dates.find(({ date }) => !on || date?.day === on) ?? dates[0] ?? null
    const is = screenOf(after)
    return {
      id,
      device: id,
      did,
      seen: new Set(seen),
      waits: new Set(),
      before: was,
      after: is,
      open,
    }
  })
  const story = {
    logs,
    forgotten,
    contested: new Map(contested.map((id) => [id, [lost]])),
    wasFull: false,
  }
  const devices = [{ id: 0, records: end, offers }]
  const met: Met = new Map()
  const { faults, accepted } = checkTexts(story, devices, nameOf, met)
  const args = [screenOf(end), nameOf, met, accepted] as const
  return {
    faults: [...faults, ...checkDates(story, devices, ...args)],
    met: [...met.keys()],
  }
}

describe("a deleted date is taken back, and the series ends earlier elsewhere", () => {
  const without = recordsOf(club(LAST), hide(FOURTH))
  const back = { did: undo, before: without, after: recordsOf(club(LAST)) }
  const ended = {
    did: save("Club"),
    before: without,
    after: recordsOf(club(THIRD), hide(FOURTH)),
  }

  it("accepts that the date is after the new end", () =>
    expect(read([back, ended], recordsOf(club(THIRD)))).toEqual({
      faults: [],
      met: ["endedMeanwhile"],
    }))

  it("refuses it without an undo", () => {
    const { faults } = read(
      [{ ...back, did: { do: "other" } }, ended],
      recordsOf(club(THIRD)),
    )
    expect(faults.at(-1)).toBe(`club ${FOURTH} shows no more (0)`)
  })

  it("refuses it when the other device changed the title, and no rule", () => {
    const named = recordsOf(club(LAST, "Yoga"), hide(FOURTH))
    const { faults } = read(
      [back, { ...ended, did: save("Yoga"), after: named }],
      named,
    )
    expect(faults.at(-1)).toBe(`club ${FOURTH} shows no more (0)`)
  })

  it("refuses a date that is hidden before the new end", () => {
    const was = recordsOf(club(LAST), hide(SECOND))
    const end = recordsOf(club(THIRD), hide(SECOND))
    const { faults } = read(
      [
        { ...back, before: was },
        { ...ended, before: was, after: end },
      ],
      end,
    )
    expect(faults.at(-1)).toBe(`club ${SECOND} shows no more (0)`)
  })

  it("refuses that a title goes with the dates", () => {
    const typed = recordsOf(club(SECOND), judo(LAST))
    const { faults } = read(
      [
        { did: save("Judo"), before: recordsOf(club(LAST)), after: typed },
        { did: undo, before: recordsOf(club(SECOND)), after: typed, seen: [0] },
        {
          did: save("Club"),
          before: recordsOf(club(SECOND)),
          after: recordsOf(club(FIRST)),
        },
      ],
      recordsOf(club(FIRST)),
    )
    expect(faults[0]).toBe('"Judo", typed by 0 in title, is lost')
  })
})

describe("a task is on another date at the end", () => {
  const series = recordsOf(club(LAST))
  const onSecond = [club(LAST), changed(SECOND), racket(`changed ${SECOND}`)]
  const made: Step = {
    did: { do: "other" },
    before: recordsOf(),
    after: series,
  }
  const typing = {
    did: typeOn(SECOND),
    on: SECOND,
    before: series,
    after: recordsOf(...onSecond),
    seen: [0],
  }
  const moved = `"Racket", typed by 1 on club ${SECOND}, is on club`

  it("refuses it when two later rules keep both dates", () => {
    const thirdToo = [changed(SECOND), changed(THIRD)]
    const wrong = racket(`changed ${THIRD}`)
    const before = recordsOf(club(LAST), ...thirdToo, wrong)
    const endOn = (day: string) => ({
      did: save("Club"),
      before,
      after: recordsOf(club(day), ...thirdToo, wrong),
      seen: [0, 1],
    })
    const { faults } = read(
      [made, typing, endOn(THIRD), endOn(FOURTH)],
      recordsOf(club(FOURTH), ...thirdToo, wrong),
    )
    expect(faults).toContain(`${moved} ${THIRD}`)
  })

  it("refuses the first date of the series, which nobody moved", () => {
    const end = recordsOf(club(LAST), changed(SECOND), racket("club"))
    expect(read([made, typing], end).faults).toContain(`${moved} ${FIRST}`)
  })

  describe("on a series", () => {
    const [on, there] = [
      recordsOf(club(LAST), racket("club")),
      changed(THIRD, "2026-10-05"),
    ]
    const typed = { ...typing, did: typeOn(FIRST), on: FIRST, after: on }
    const earlier = recordsOf(club(LAST), there, racket("club"))
    const move = { did: save("Club"), before: on, after: earlier }

    it("accepts the date that a student moved before the first one since", () =>
      expect(
        read([made, typed, { ...move, seen: [0, 1] }], earlier).faults,
      ).toEqual([]))

    // The first date was deleted, and "Jamais" on the second one frees its day.
    it("accepts the first date that Jamais shows again, and no other one", () => {
      const once = { ...changed(SECOND), record: "club" }
      const kept = {
        ...once,
        fields: { ...once.fields, partOf: null, repeat: null },
      }
      const without = recordsOf(club(LAST), hide(FIRST))
      const end = recordsOf(club(LAST), racket("club"))
      const stories = [without, recordsOf(club(LAST))].map((before) =>
        read(
          [
            { ...made, after: before },
            {
              did: jamais,
              on: SECOND,
              before,
              after: recordsOf(kept),
              seen: [0],
            },
            {
              ...typing,
              did: { ...typeOn(SECOND), open: { event: "club", day: null } },
              before: recordsOf(kept),
              after: recordsOf(kept, racket("club")),
              seen: [0, 1],
            },
          ],
          end,
          [],
          (date) => (date.date ? keyOfDate(date) : `club ${SECOND}`),
        ).faults.filter((fault) => fault.startsWith('"Racket"')),
      )
      expect(stories).toEqual([
        [],
        [`"Racket", typed by 2 on club ${SECOND}, is on club ${FIRST}`],
      ])
    })

    it("refuses it when the task is on that date, and not on the series", () => {
      const end = recordsOf(club(LAST), there, racket(`changed ${THIRD}`))
      const { faults } = read([made, typed, { ...move, seen: [0, 1] }], end)
      expect(faults).toContain(
        `"Racket", typed by 1 on club ${FIRST}, is on club ${THIRD}`,
      )
    })
  })
})

describe("an end is taken back, and a part made elsewhere has the dates after it", () => {
  // A part ends the series before it: that one stays as it is.
  const part = (title: string): Item => ({
    ...judo(LAST),
    record: title,
    fields: { ...judo(LAST).fields, title },
  })
  const series = recordsOf(club(LAST))
  const chess = recordsOf(club(LAST, "Chess"))
  const yoga = recordsOf(club(LAST), part("Yoga"))
  const ended = recordsOf(club(SECOND, "Chess"))
  const steps: Step[] = [
    { did: { do: "other" }, before: recordsOf(), after: series },
    { did: save("Yoga"), before: series, after: yoga, seen: [0] },
    { did: undo, before: yoga, after: series, seen: [0, 1] },
    { did: save("Chess"), before: series, after: chess, seen: [0] },
    {
      did: save("Club"),
      before: series,
      after: recordsOf(club(LAST), part("Club")),
      seen: [0, 1, 2],
    },
    { did: save("Chess"), before: chess, after: ended, seen: [0, 3] },
    { did: undo, before: ended, after: chess, seen: [0, 1, 2, 3, 5] },
  ]

  it("accepts that the part keeps its title", () => {
    const end = recordsOf(club(LAST, "Chess"), part("Club"))
    const { faults, met } = read(steps, end)
    expect(faults).toEqual([])
    expect(met).toEqual(["partMadeMeanwhile"])
  })
  it("refuses a title that was taken back before the part was made", () => {
    const end = recordsOf(club(LAST, "Chess"), part("Yoga"))
    expect(read(steps, end).faults.join()).toContain(
      `club ${LAST} has title "Yoga", not "Club" (2) or "Chess" (3)`,
    )
  })
})

describe("a deleted date shows again, and two devices changed the rule", () => {
  const isHidden = (hidden: boolean): Item => ({
    ...hide(SECOND),
    fields: { ...hide(SECOND).fields, hidden },
  })
  const series = recordsOf(club(LAST))
  const deleted = recordsOf(club(LAST), hide(SECOND))
  const end = recordsOf(club(FOURTH), isHidden(false))
  /** "Jamais" on the first date, which gives the hidden dates back or not. */
  const stories = (hidden: boolean): Step[] => {
    const { repeat: _, ...fields } = club(LAST).fields
    return [
      { did: { do: "other" }, before: recordsOf(), after: series },
      {
        did: remove(SECOND),
        on: SECOND,
        before: series,
        after: deleted,
        seen: [0],
      },
      {
        did: jamais,
        before: deleted,
        after: recordsOf({ ...club(LAST), fields }, isHidden(hidden)),
        seen: [0, 1],
      },
      {
        did: save("Club"),
        before: series,
        after: recordsOf(club(FOURTH)),
        seen: [0],
      },
    ]
  }

  it("accepts it when Jamais gave that date back", () =>
    expect(read(stories(false), end).faults).toEqual([]))

  it("refuses it when nobody gave it back", () =>
    expect(read(stories(true), end).faults).toContain(
      `club ${SECOND} shows again (1)`,
    ))
})

describe("a date is deleted in a new part, and Jamais gives it back", () => {
  const { repeat: _, ...fields } = club(LAST).fields
  const series = recordsOf(club(LAST))
  const cut = recordsOf(club(FIRST), judo(LAST))
  const shown: Item = {
    ...hide(THIRD),
    fields: { ...hide(THIRD).fields, hidden: false },
  }
  const once: Item = { ...club(LAST), fields }
  const end = recordsOf(once, judo(LAST), shown)
  /** The steps that the deletion in the part, and Jamais, had seen of the other device. */
  const play = (deletion: number[], ofJamais: number[]) => {
    const steps: Step[] = [
      { did: { do: "other" }, before: recordsOf(), after: series },
      { did: save("Judo"), before: series, after: cut, seen: [0] },
      {
        did: remove(THIRD),
        on: THIRD,
        before: series,
        after: recordsOf(club(LAST), hide(THIRD)),
        seen: [0],
      },
      {
        did: remove(THIRD),
        on: THIRD,
        before: cut,
        after: recordsOf(club(FIRST), judo(LAST), hide(THIRD)),
        seen: [0, 1, ...deletion],
      },
      {
        did: jamais,
        before: recordsOf(club(LAST), hide(THIRD)),
        after: recordsOf(once, shown),
        seen: [0, 2, ...ofJamais],
      },
    ]
    return read(steps, end).faults.join()
  }
  const again = `${THIRD} shows again`

  it("accepts it when neither had seen the other", () =>
    expect(play([], [])).not.toContain(again))
  it("refuses it when Jamais had seen the part and its deletion", () =>
    expect(play([], [1, 3])).toContain(again))
  it("refuses it when the deletion had seen Jamais", () =>
    expect(play([2, 4], [])).toContain(again))
})

describe("an event shows once again, beside a date of it that was changed alone", () => {
  const { repeat: _, ...fields } = club(LAST).fields
  const once = recordsOf({ ...club(LAST), fields })
  const series = recordsOf(club(LAST))
  const steps: Step[] = [
    { did: { do: "other" }, before: recordsOf(), after: once },
    { did: save("Club"), before: once, after: series, seen: [0] },
    {
      did: { ...typeOn(FIRST), task: null },
      before: series,
      after: recordsOf(club(LAST), changed(FIRST)),
      seen: [0, 1],
    },
  ]
  const end = recordsOf({ ...club(LAST), fields }, changed(FIRST))

  it("accepts it when a restore can have taken the rule back", () =>
    expect(read(steps, end, [0, 1]).faults).toEqual([]))

  it("refuses a second copy of the changed date", () => {
    const copy = { ...changed(FIRST), record: "copy" }
    const twice = recordsOf({ ...club(LAST), fields }, changed(FIRST), copy)
    expect(read(steps, twice, [0, 1]).faults).toContain(
      `club ${FIRST} shows twice (2)`,
    )
  })

  it("refuses it when no other device had another rule", () =>
    expect(read(steps, end, [0]).faults).toContain(
      `club ${FIRST} shows twice (2)`,
    ))
})

describe("a date is deleted, and a new rule moves it elsewhere", () => {
  const SATURDAY = "2026-10-24"
  const onSaturdays: Item = {
    ...club(LAST),
    fields: { ...club(LAST).fields, ...weekly("2026-10-10", LAST) },
  }
  const before = recordsOf(club(LAST), changed(THIRD))
  const end = recordsOf(onSaturdays)
  /** The day that the changed date names once the rule is there, and what its device saw. */
  const tell = (day: string, seen: number[] = [0]) => {
    const own = { ...changed(day), record: `changed ${THIRD}` }
    return read(
      [
        { did: { do: "other" }, before: recordsOf(), after: before },
        {
          did: remove(THIRD),
          on: THIRD,
          before,
          after: recordsOf(club(LAST), hide(THIRD)),
          seen: [0],
        },
        {
          did: save("Club"),
          before,
          after: recordsOf(onSaturdays, own),
          seen,
        },
      ],
      end,
      [],
      // The judge follows a date that a new rule moves.
      (date) => keyOf(date).replace(SATURDAY, THIRD),
    )
  }
  const again = `club ${THIRD} shows again`

  it("accepts it on the day that the rule gives", () => {
    const { faults, met } = tell(SATURDAY)
    expect(faults).toEqual([])
    expect(met).toEqual(["deletedThenMoved"])
  })
  it("refuses it when the rule did not move that date", () =>
    expect(tell(THIRD).faults.join()).toContain(again))
  it("refuses it when the other device had seen the deletion", () =>
    expect(tell(SATURDAY, [0, 1]).faults.join()).toContain(again))
})

describe("two devices make one event repeat, and one changes its first date alone", () => {
  const NEXT = "2026-10-09"
  const own = changed(FIRST)
  const start = (...items: Item[]) => recordsOf(club(SECOND), ...items)
  const onceOn = (day: string) =>
    recordsOf({
      ...club(SECOND),
      fields: {
        title: "Club",
        partOf: null,
        ...weekly(day, SECOND),
        repeat: null,
      },
    })
  const repeats: Item = {
    ...club(SECOND),
    fields: { title: "Club", partOf: null, ...weekly(NEXT, SECOND) },
  }
  const now = recordsOf(repeats, own, hide(FIRST), racket(own.record))
  const tell = ({
    seen = [1],
    starter = onceOn(FIRST),
  }: { seen?: number[]; starter?: Records } = {}) =>
    read(
      [
        { did: save("Club"), before: onceOn(NEXT), after: recordsOf(repeats) },
        { did: save("Club"), before: starter, after: start() },
        {
          did: typeOn(FIRST),
          before: start(),
          after: start(own, hide(FIRST), racket(own.record)),
          seen,
        },
      ],
      now,
      [],
      // One date for the judge, on two days.
      (date) => keyOf(date).replace(NEXT, FIRST),
    )
  const twice = `club ${FIRST} shows twice`

  it("accepts the first date of each rule", () => {
    const { faults, met } = tell()
    expect(faults).toEqual([])
    expect(met).toContain("startedTwice")
  })
  it("refuses it when the device that changed the date had seen the two rules", () =>
    expect(tell({ seen: [0, 1] }).faults.join()).toContain(twice))
  it("refuses it when the event repeated already on that device", () =>
    expect(tell({ starter: start() }).faults.join()).toContain(twice))
})

describe("a part leaves another one of the same day, and has a new weekday elsewhere", () => {
  const MONDAY = "2026-10-26"
  const ended = club(SECOND)
  const part = (record: string, fields: Fields = {}): Item => ({
    ...judo(LAST),
    record,
    fields: { ...judo(LAST).fields, title: record, ...fields },
  })
  const series = recordsOf(club(LAST))
  const both = recordsOf(ended, part("Judo"), part("Yoga"))
  const left = { partOf: null }
  const alone = recordsOf(ended, part("Judo", left), part("Yoga", left))
  const onMondays = weekly(MONDAY, LAST)
  const mine = recordsOf(ended, part("Judo"))
  const moved = recordsOf(ended, part("Judo", onMondays))
  const tell = (now: Item, leaving = alone) =>
    read(
      [
        { did: save("Judo"), before: series, after: mine },
        {
          did: save("Yoga"),
          before: series,
          after: recordsOf(ended, part("Yoga")),
        },
        { did: save("Judo"), before: mine, after: moved, seen: [0] },
        { did: save("Yoga"), before: both, after: leaving, seen: [0, 1] },
      ],
      recordsOf(ended, now, part("Yoga", left)),
      [],
      // The judge knows that each part still has the Thursdays of the series.
      (date) =>
        [THIRD, FOURTH, LAST].includes(date.date?.day ?? "")
          ? `club ${date.date?.day}`
          : keyOf(date),
    )
  const noMore = `club ${MONDAY} shows no more (2)`

  it("accepts its new days under its own name", () => {
    const { faults, met } = tell(part("Judo", { ...onMondays, ...left }))
    expect(faults).toEqual([])
    expect(met).toContain("detachedPart")
  })
  it("refuses that it forgets its new weekday", () =>
    expect(tell(part("Judo", left)).faults).toContain(noMore))
  it("refuses that its new days have another hour", () => {
    const time = {
      startsAt: `${MONDAY}T17:00:00.000Z`,
      endsAt: `${MONDAY}T18:00:00.000Z`,
    }
    const late = part("Judo", { ...onMondays, ...left, time })
    expect(tell(late).faults).toContain(noMore)
  })
  it("refuses it when that part did not leave", () => {
    const yoga = recordsOf(ended, part("Judo"), part("Yoga", left))
    const now = part("Judo", { ...onMondays, ...left })
    expect(tell(now, yoga).faults).toContain(noMore)
  })
})

describe("an event that Jamais kept moves, and has its rule back", () => {
  const timeOf = (day: string, hour: string) => ({
    startsAt: `${day}T${hour}:00:00.000Z`,
    endsAt: `${day}T${Number(hour) + 1}:00:00.000Z`,
  })
  const kept = (day: string, hour: string): Item => ({
    ...club(LAST),
    fields: { ...club(LAST).fields, repeat: null, time: timeOf(day, hour) },
  })
  const [once, moved] = [kept(FIRST, "16"), kept(SECOND, "17")].map((one) =>
    recordsOf(one),
  ) as [Records, Records]
  const steps: Step[] = [
    { did: jamais, before: recordsOf(club(LAST)), after: once },
    { did: save("Club"), before: once, after: moved, seen: [0] },
  ]
  const end = recordsOf({
    ...club(LAST),
    fields: { ...club(LAST).fields, time: timeOf(SECOND, "17") },
  })
  const wrong = `club ${FIRST} has time`

  it("accepts the day of the rule after a restore from before Jamais", () => {
    const { faults, met } = read(steps, end, [0])
    expect(faults).toEqual([])
    expect(met).toContain("serverRestored")
  })
  it("refuses it when no server came back from a backup", () =>
    expect(read(steps, end).faults.join()).toContain(wrong))
  it("refuses it when every device had Jamais already at the restore", () =>
    expect(read(steps, end, [], keyOf, 1).faults.join()).toContain(wrong))
  it("refuses another rule than the one that a device had then", () => {
    const shorter = recordsOf({
      ...club(THIRD),
      fields: { ...club(THIRD).fields, time: timeOf(SECOND, "17") },
    })
    expect(read(steps, shorter, [0]).faults.join()).toContain(wrong)
  })
  it("refuses another hour than the one that the student gave", () => {
    const late = recordsOf({
      ...club(LAST),
      fields: { ...club(LAST).fields, time: timeOf(SECOND, "18") },
    })
    expect(read(steps, late, [0]).faults.join()).toContain(wrong)
  })
})

describe("an event shows once, though its date was deleted, and has a rule again", () => {
  const { repeat: _, ...fields } = club(LAST).fields
  const once: Item = { ...club(LAST), fields: { ...fields, repeat: null } }
  const series = recordsOf(club(LAST))
  const alone = recordsOf(once, hide(FIRST))
  const typed = recordsOf(once, hide(FIRST), racket("club"))
  const end = recordsOf(club(THIRD), hide(FIRST), racket("club"))
  /** What the task had seen, and the owner that it has at the end. */
  const play = (seen: number[], after = end) =>
    read(
      [
        { did: { do: "other" }, before: recordsOf(), after: series },
        {
          did: remove(FIRST),
          before: series,
          after: recordsOf(club(LAST), hide(FIRST)),
          seen: [0],
        },
        { did: jamais, before: series, after: recordsOf(once), seen: [0] },
        {
          did: save("Club"),
          before: series,
          after: recordsOf(club(THIRD)),
          seen: [0],
        },
        {
          did: { ...typeOn(FIRST), open: { event: "club", day: null } },
          before: alone,
          after: typed,
          seen,
        },
      ],
      after,
    )
  const wrong = `"Racket", typed by 4 on club ${FIRST}, is on`

  it("accepts the task on the next date of the series", () => {
    const { faults, met } = play([0, 1, 2])
    expect(faults).toEqual([])
    expect(met).toContain("startHidden")
  })
  it("refuses it when the task had seen the new rule", () =>
    expect(play([0, 1, 2, 3]).faults.join()).toContain(wrong))
  it("refuses it on another date than the series says", () => {
    const there = [changed(THIRD), racket(`changed ${THIRD}`)]
    const elsewhere = recordsOf(club(THIRD), hide(FIRST), ...there)
    expect(play([0, 1, 2], elsewhere).faults.join()).toContain(wrong)
  })
})

describe("two titles are missing on a date that became an event of its own", () => {
  const series = recordsOf(club(LAST))
  const own = [changed(SECOND), racket(`changed ${SECOND}`)]
  const steps: Step[] = [
    { did: { do: "other" }, before: recordsOf(), after: series },
    ...["Yoga", "Judo"].map((title) => ({
      did: save(title),
      before: series,
      after: recordsOf(club(LAST, title)),
      seen: [0],
    })),
    {
      did: typeOn(SECOND),
      on: SECOND,
      before: series,
      after: recordsOf(club(LAST), ...own),
      seen: [0, 1],
    },
  ]
  const end = recordsOf(club(LAST, "Judo"), ...own)
  const wrong = `club ${SECOND} has title`
  const tell = (contested: number[]) =>
    read(steps, end, contested, keyOf, 0, { lost: TITLE })

  it("accepts it when a restore took one, and the date had not seen the other", () => {
    const { faults, met } = tell([1])
    expect(faults).toEqual([])
    expect(met).toEqual(
      expect.arrayContaining(["dateMadeMeanwhile", "serverRestored"]),
    )
  })
  it("refuses it when the restore took only the one that the date had not seen", () =>
    expect(tell([2]).faults.join()).toContain(wrong))
  it("refuses it when no server came back from a backup", () =>
    expect(tell([]).faults.join()).toContain(wrong))
})

describe("two devices bring a deleted event back, and only one has its rule", () => {
  const once: Item = {
    ...club(LAST),
    fields: { ...club(LAST).fields, repeat: null },
  }
  const back = recordsOf(club(LAST))
  const end = recordsOf(once)
  const lineOf = (item: Item, closed = false): OfferedText => ({
    kind: "personalEvent",
    record: "line",
    fields: item.fields,
    tasks: [],
    offeredAt: `${FIRST}T10:00:00.000Z`,
    deletedHere: false,
    restored: false,
    closed,
  })
  const tell = (offers: OfferedText[], seen: number[] = [], other = end) => {
    const steps: Step[] = [
      { did: { do: "other" }, before: recordsOf(), after: back },
      { did: { do: "other" }, before: recordsOf(), after: other, seen },
    ]
    const { faults, met } = read(steps, end, [], keyOf, 0, { offers })
    return { met, isAccepted: faults.length === 0 }
  }

  it("accepts it when the line with the rule is open again", () =>
    expect(tell([lineOf(club(LAST))])).toEqual({
      met: ["broughtBackTwice"],
      isAccepted: true,
    }))
  it.each([
    ["there is no line", []],
    ["the line is closed", [lineOf(club(LAST), true)]],
    ["the line has no rule", [lineOf(once)]],
    ["the line has another title", [lineOf(club(LAST, "Yoga"))]],
  ])("refuses it when %s", (_, offers) =>
    expect(tell(offers).isAccepted).toBe(false),
  )
  it("refuses it when the other device had seen the rule", () =>
    expect(tell([lineOf(club(LAST))], [0]).isAccepted).toBe(false))
  it("refuses it when the other device brought it back with a rule too", () =>
    expect(tell([lineOf(club(LAST))], [], back).isAccepted).toBe(false))
})
