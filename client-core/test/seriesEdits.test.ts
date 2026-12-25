import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  planSeriesEdit,
  questionOfSeriesEdit,
  type SeriesContent,
  type SeriesPlan,
  type SeriesWrite,
} from "../src/events"
import {
  askedIn,
  calendarOf,
  clock,
  contentOf,
  createIds,
  detailsOf,
  editOf,
  type Example,
  EXAMPLES,
  faultsBetween,
  isLoss,
  lineOf,
  piecesOf,
  type Range,
  receive,
  receiveAll,
  type Step,
} from "./seriesEdits"

const rangeOf = ({ from, to }: Example): Range => ({
  from: new Date(from),
  to: new Date(to),
})

type Played = {
  example: Example
  step: Step
  content: SeriesContent
  plan: SeriesPlan | null
  question: unknown
}

/** Every step with the content that the ones before it left. */
const PLAYED: Played[] = EXAMPLES.flatMap((example) => {
  const ids = createIds()
  let content = contentOf(example)
  return example.steps.map((step) => {
    const input = { content, open: step.open, edit: editOf(step), clock }
    const { answer } = step
    const plan = planSeriesEdit({
      ...input,
      question: askedIn(step),
      answer,
      ids,
    })
    const played = {
      example,
      step,
      content,
      plan,
      question: questionOfSeriesEdit(input),
    }
    if (plan) content = receiveAll(content, plan.writes)
    return played
  })
})

const NAMED = PLAYED.map(
  (played) =>
    [
      `${played.example.name}${played.example.steps.length > 1 ? `, step ${played.example.steps.indexOf(played.step) + 1}` : ""}`,
      played,
    ] as const,
)
const WRITTEN = NAMED.flatMap(([name, { plan, ...played }]) =>
  plan ? [[name, { ...played, plan }] as const] : [],
)

/** With its dates in text, and the order in which a change writes its fields. */
const plain = (writes: unknown): unknown => JSON.parse(JSON.stringify(writes))
const orderOf = (writes: unknown[]) =>
  (writes as SeriesWrite[]).map((write) =>
    write.do === "change" ? Object.keys(write.fields) : [],
  )

/** `JSON.parse` keeps the last of two values with the same name, and says nothing. */
function repeatedNamesIn(json: string): string[] {
  const open: Set<string>[] = []
  const repeated: string[] = []
  for (const [token, name] of json.matchAll(
    /"((?:[^"\\]|\\.)*)"\s*:|"(?:[^"\\]|\\.)*"|[{}]/gu,
  )) {
    if (token === "{") open.push(new Set())
    else if (token === "}") open.pop()
    else if (name !== undefined) {
      if (open.at(-1)?.has(name)) repeated.push(name)
      open.at(-1)?.add(name)
    }
  }
  return repeated
}

describe("the file of the examples", () => {
  it("gives each name once", () => {
    const file = new URL("../examples/repeats.json", import.meta.url)
    expect(repeatedNamesIn(readFileSync(file, "utf8"))).toEqual([])
    expect(
      repeatedNamesIn('{"a": {"b": "c:"}, "b": [{"a": 1}], "a": 2}'),
    ).toEqual(["a"])
  })
})

describe("what an edit of a series writes", () => {
  it.each(NAMED)("%s", (_, { example, step, content, plan, question }) => {
    expect(question).toEqual(step.question)
    expect(plan && plain(plan.writes)).toEqual(step.writes)
    if (!plan || !step.writes) return
    expect(orderOf(plan.writes)).toEqual(orderOf(step.writes))
    expect(plan.event).toBe(step.event)
    const after = receiveAll(content, plan.writes)
    expect(calendarOf(after, rangeOf(example)).map(lineOf)).toEqual(
      step.calendar,
    )
    if (!step.undo) return
    expect(plain(plan.undo)).toEqual(step.undo)
    expect(orderOf(plan.undo)).toEqual(orderOf(step.undo))
  })
})

describe("the undo of an edit", () => {
  it.each(WRITTEN)("gives the calendar from before: %s", (_, played) => {
    const { example, content, plan } = played
    const range = rangeOf(example)
    const undone = receiveAll(content, [...plan.writes, ...plan.undo])
    expect(calendarOf(undone, range).map(detailsOf)).toEqual(
      calendarOf(content, range).map(detailsOf),
    )
  })
})

/** The rule of the examples is on one clock at a time. */
const zoneOf = ({ events }: SeriesContent): string => {
  const rules = events.map(({ repeat }) => repeat as { zone?: string } | null)
  return rules.find((rule) => rule?.zone)?.zone ?? "Europe/Paris"
}

/**
 * Two series that start on the same day share the names of their dates, so an event that
 * takes the date of one hides the date of the other until its own event arrives.
 */
const hasTwins = ({ events }: Example) => events.includes("twin22")

/** The other devices receive the records one by one, or field by field. */
function faultsOfMessages(
  content: SeriesContent,
  writes: SeriesWrite[],
  range: Range,
  missing: number,
) {
  const zone = zoneOf(content)
  const before = calendarOf(content, range)
  const after = calendarOf(receiveAll(content, writes), range)
  let now = content
  return piecesOf(writes).flatMap((piece, rank) => {
    now = receive(now, piece)
    const faults = faultsBetween(
      { before, now: calendarOf(now, range), after },
      { zone, missing },
    )
    return faults.map((fault) => `after ${rank + 1}: ${fault}`)
  })
}

describe("an edit that arrives in several messages", () => {
  it.each(WRITTEN)("loses no date in between: %s", (_, played) => {
    const { example, content, plan } = played
    const range = rangeOf(example)
    const missing = hasTwins(example) ? 1 : 0
    expect(faultsOfMessages(content, plan.writes, range, missing)).toEqual([])
    const edited = receiveAll(content, plan.writes)
    expect(faultsOfMessages(edited, plan.undo, range, missing)).toEqual([])
  })
})

describe("a creation that a full account refuses", () => {
  it.each(WRITTEN)("loses at most the changed date: %s", (_, played) => {
    const { example, content, plan } = played
    const range = rangeOf(example)
    const before = calendarOf(content, range)
    const after = calendarOf(receiveAll(content, plan.writes), range)
    for (const write of plan.writes) {
      if (write.do !== "create") continue
      const refused = new Set([write.record])
      const received = receiveAll(content, plan.writes, refused)
      const now = calendarOf(received, range, refused)
      const isDate = write.kind === "personalEvent" && !write.fields.repeat
      expect(
        faultsBetween(
          { before, now, after },
          {
            zone: zoneOf(content),
            missing: isDate || hasTwins(example) ? 1 : 0,
          },
        ).filter((fault) => isLoss(write, fault)),
        `without ${write.record}`,
      ).toEqual([])
    }
  })
})
