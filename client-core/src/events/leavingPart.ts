import { type Day, dayOfNumber, numberOfDay } from "./days"
import { gives, type Series } from "./families"
import {
  canEndBefore,
  changedOf,
  type DateOfSeries,
  dayBefore,
  findOpenDate,
  firstChangedOf,
  type Found,
  previousOf,
  startOf,
} from "./openDate"
import { type DateOf, daysOfRule, type Repeat, REPEAT_LIMITS } from "./repeat"
import type {
  SeriesContent,
  SeriesEdit,
  SeriesEditInput,
  SeriesEvent,
  SeriesEventFields,
} from "./seriesEdit"
import { readAgain } from "./typedChange"

// Two devices can each start a part on the same day. The dates of both then have the same
// names, and nothing stored says which part a mark or a changed date is about. So the first
// edit of one of them makes each of them a series of its own: what another device sends late
// then reaches neither. The first series cannot leave, because its id is the name of the
// family: the others do.

export type LeavingStep =
  | { hide: DateOf }
  | { tasksOf: string; to: string }
  | { event: SeriesEvent; fields: Partial<SeriesEventFields> }

const endBy = (repeat: Repeat, last: Day): Repeat =>
  repeat.until && repeat.until <= last ? repeat : { ...repeat, until: last }

/** Its rule has no day before the next part: it has no name in common with the others. */
const isEmpty = ({ repeat, first, last }: Series<SeriesEvent>) =>
  daysOfRule(repeat, first, last).next().done === true

/** The parts that must leave before the open one is edited, by their ids. */
function partsToLeave(
  { series }: DateOfSeries,
  all: readonly Series<SeriesEvent>[],
): string[] {
  const { family } = series
  const start = startOf(series)
  const others = all.filter(
    (other) =>
      other !== series && other.family === family && startOf(other) === start,
  )
  const starts = series.starts.filter((day) => day === start).length
  if (starts - others.filter(isEmpty).length < 2) return []
  // Without a part that starts there, a series that cannot hold an end would go on. The
  // open one then leaves alone. The first series never does: it stays, and is enough.
  const canAllLeave = previousOf(family, start, all).every(
    (one) =>
      dayBefore(one, start) >= one.repeat.from && canEndBefore(one, start),
  )
  if (!canAllLeave && series.event.id !== family) return [series.event.id]
  return [series, ...others.filter((other) => !isEmpty(other))].flatMap(
    ({ event }) => (event.id === family ? [] : [event.id]),
  )
}

/** In an order where every device shows the same calendar after each step. */
function stepsOf(
  part: Series<SeriesEvent>,
  { all, content }: Pick<Found, "all" | "content">,
): LeavingStep[] {
  const { event, family, first, last } = part
  const start = startOf(part)
  const nameIn = (day: Day): DateOf => ({ event: event.id, day })

  const removed = content.marks.flatMap(({ date, hidden }) =>
    hidden && date.event === family && date.day >= start ? [date.day] : [],
  )
  const given = part.changes.filter(({ day }) => gives(part, day))
  const hidden = new Set([...removed, ...given.map(({ day }) => day)])
  // Its own go with it. One that another part gives too is of neither, and stays so.
  const changed = changedOf(part)
  const isOwn = (event: SeriesEvent) =>
    changed.some((date) => date.event === event)

  // The tasks of a series show on its first date, and must stay there: for one record,
  // neither family gives that date.
  const holder = firstChangedOf(part)

  // Its family no longer says where it starts and ends.
  const [from = first] = daysOfRule(part.repeat, first, last)
  const whole = { ...part.repeat, from: dayOfNumber(from) }
  const repeat =
    last > numberOfDay(REPEAT_LIMITS.until)
      ? whole
      : endBy(whole, dayOfNumber(last))

  return [
    ...[...hidden].sort().map((day): LeavingStep => ({ hide: nameIn(day) })),
    ...previousOf(family, start, all).flatMap((one): LeavingStep[] => {
      const until = dayBefore(one, start)
      // One that shows nothing has no end to write.
      return until >= one.repeat.from && canEndBefore(one, start)
        ? [{ event: one.event, fields: { repeat: endBy(one.repeat, until) } }]
        : []
    }),
    ...(holder ? [{ tasksOf: event.id, to: holder.id }] : []),
    ...given.flatMap((date): LeavingStep[] => [
      { hide: { event: family, day: date.day } },
      {
        event: date.event,
        fields: { partOf: isOwn(date.event) ? nameIn(date.day) : null },
      },
    ]),
    { event, fields: { repeat } },
    { event, fields: { partOf: null } },
  ]
}

function take(content: SeriesContent, step: LeavingStep): SeriesContent {
  if ("hide" in step) {
    const { event, day } = step.hide
    const others = content.marks.filter(
      ({ date }) => date.event !== event || date.day !== day,
    )
    return { ...content, marks: [...others, { date: step.hide, hidden: true }] }
  }
  if ("tasksOf" in step) {
    const { tasksOf, to: personalEvent } = step
    const tasks = content.tasks.map((task) =>
      "personalEvent" in task.owner && task.owner.personalEvent === tasksOf
        ? { ...task, owner: { personalEvent } }
        : task,
    )
    return { ...content, tasks }
  }
  const events = content.events.map((event) =>
    event.id === step.event.id ? { ...event, ...step.fields } : event,
  )
  return { ...content, events }
}

type Opening = { found: Found; steps: LeavingStep[] }

/** The open date, once no other part has the names of its series. */
function openAlone({
  content,
  open,
  clock,
}: Omit<SeriesEditInput, "edit">): Opening | null {
  const found = findOpenDate(content, open, clock)
  if (!found?.opened.series) return found && { found, steps: [] }
  const steps: LeavingStep[] = []
  let now: Found | null = found
  for (const id of partsToLeave(found.opened, found.all)) {
    const part = now?.all.find(({ event }) => event.id === id)
    if (!now || !part) continue
    const next = stepsOf(part, now)
    steps.push(...next)
    now = findOpenDate(next.reduce(take, now.content), open, clock)
  }
  return now && { found: now, steps }
}

/** The open date, and the edit with what that date has now where nothing was typed. */
export function openForEdit({
  edit,
  ...input
}: SeriesEditInput): (Opening & { edit: SeriesEdit }) | null {
  const opening = openAlone(input)
  if (!opening || edit.do !== "change") return opening && { ...opening, edit }
  const form = readAgain(opening.found.opened, edit, input.clock)
  return { ...opening, edit: { ...edit, form } }
}
