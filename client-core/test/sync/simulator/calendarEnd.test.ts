import { describe, expect, it } from "vitest"
import type { Fields, LocalRecord } from "../../../src/sync/contract"
import { keyOfDate } from "./calendar"
import { checkDates, type Met } from "./calendarEnd"
import type { Did, Log } from "./calendarJudge"
import { type Records, screenOf } from "./calendarStep"
import { checkTexts } from "./calendarTexts"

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
  edit: { do: "change", form: { opened: form("Club"), saved: form(title) } },
  task: null,
})
const undo: Did = { do: "undo" }

type Step = { did: Did; before: Records; after: Records; seen?: number[] }
function read(steps: readonly Step[], end: Records) {
  const logs = steps.map(({ did, before, after, seen = [] }, id): Log => {
    const was = screenOf(before)
    const [open = null] = was.calendar.dates
    const is = screenOf(after)
    return {
      id,
      device: id,
      did,
      seen: new Set(seen),
      before: was,
      after: is,
      open,
    }
  })
  const story = { logs, forgotten: 0, wasFull: false }
  const devices = [{ id: 0, records: end, offers: [] }]
  const met: Met = new Map()
  const { faults, accepted } = checkTexts(story, devices, keyOfDate, met)
  const args = [screenOf(end), keyOfDate, met, accepted] as const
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
