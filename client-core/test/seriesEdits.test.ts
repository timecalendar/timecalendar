import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  findDate,
  planSeriesEdit,
  questionOfSeriesEdit,
  type SeriesContent,
  type SeriesPlan,
  type SeriesWrite,
  shownAfter,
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
  leavingWrites,
  lineOf,
  moreTasksIn,
  piecesOf,
  tasksOfNewSeries,
  type Range,
  receive,
  receiveAll,
  type Step,
  withoutTasksOf,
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

/** Where an edit leaves the open date: where the form says, but for a few examples. */
function startOf(content: SeriesContent, step: Step): Date | null {
  if (step.event === null) return null
  if (step.startsAt !== undefined) return new Date(step.startsAt)
  const edit = editOf(step)
  return edit.do === "change"
    ? edit.form.saved.startsAt
    : (findDate(content, step.open, clock)?.startsAt ?? null)
}

describe("what an edit of a series writes", () => {
  it.each(NAMED)("%s", (_, { example, step, content, plan, question }) => {
    expect(question).toEqual(step.question)
    expect(plan && plain(plan.writes)).toEqual(step.writes)
    if (!plan || !step.writes) return
    expect(orderOf(plan.writes)).toEqual(orderOf(step.writes))
    expect(plan.event).toBe(step.event)
    const after = receiveAll(content, plan.writes)
    const seen = shownAfter(after, plan, clock)
    expect(seen?.event ?? null).toBe(step.event)
    // Dates of one series have the same event: only the start says which one it is.
    expect(seen?.shownAt ?? null).toEqual(startOf(content, step))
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
    // Two dates at the same time come in the order of their events, which an undo changes.
    const read = (from: SeriesContent) =>
      calendarOf(from, range).map(detailsOf).toSorted()
    expect(read(undone)).toEqual(read(content))
  })
})

/** The rule of the examples is on one clock at a time. */
const zoneOf = ({ events }: SeriesContent): string => {
  const rules = events.map(({ repeat }) => repeat as { zone?: string } | null)
  return rules.find((rule) => rule?.zone)?.zone ?? "Europe/Paris"
}

/** The other devices receive the records one by one, or field by field. */
function faultsOfMessages(
  content: SeriesContent,
  writes: SeriesWrite[],
  range: Range,
  moving: ReadonlySet<string>,
) {
  const zone = zoneOf(content)
  const before = calendarOf(content, range)
  const after = calendarOf(receiveAll(content, writes), range)
  let now = content
  return piecesOf(writes).flatMap((piece, rank) => {
    now = receive(now, piece)
    const faults = faultsBetween(
      { before, now: calendarOf(now, range), after },
      { zone, moving, moreTasks: moreTasksIn(writes) },
    )
    return faults.map((fault) => `after ${rank + 1}: ${fault}`)
  })
}

describe("a part that leaves its family", () => {
  const LEAVING = WRITTEN.filter(
    ([, { plan }]) => leavingWrites(plan.writes).length > 0,
  )
  it.each(LEAVING)("changes nothing on screen: %s", (_, played) => {
    const { example, content, plan } = played
    const read = (present: SeriesContent) =>
      calendarOf(present, rangeOf(example))
        .map((row) => `${detailsOf(row)} ${row.date.event.id}`)
        .toSorted()
    const pieces = piecesOf(leavingWrites(plan.writes))
    let present = content
    pieces.forEach((piece, rank) => {
      present = receive(present, piece)
      const wanted = withoutTasksOf(content, pieces.slice(0, rank + 1))
      expect(read(present), JSON.stringify(piece)).toEqual(read(wanted))
    })
  })
})

describe("an edit that arrives in several messages", () => {
  it.each(WRITTEN)("loses no date in between: %s", (_, played) => {
    const { example, content, plan } = played
    const range = rangeOf(example)
    const leaving = leavingWrites(plan.writes)
    const writes = plan.writes.slice(leaving.length)
    const apart = receiveAll(content, leaving)
    const moving = tasksOfNewSeries(content, writes)
    expect(faultsOfMessages(apart, writes, range, moving)).toEqual([])
    const edited = receiveAll(apart, writes)
    expect(faultsOfMessages(edited, plan.undo, range, moving)).toEqual([])
  })
})

describe("a creation that a full account refuses", () => {
  it.each(WRITTEN)("loses at most the changed date: %s", (_, played) => {
    const { example, content, plan } = played
    const range = rangeOf(example)
    const before = calendarOf(content, range)
    const after = calendarOf(receiveAll(content, plan.writes), range)
    const moving = tasksOfNewSeries(content, plan.writes)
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
            missing: isDate ? 1 : 0,
            ...(isDate ? {} : { missingTasks: moving.size }),
          },
        ).filter((fault) => isLoss(write, fault)),
        `without ${write.record}`,
      ).toEqual([])
    }
  })
})
