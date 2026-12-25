import { type Day, dayOfNumber, numberOfDay } from "./days"
import type { Series } from "./families"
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
  SeriesEditInput,
  SeriesEvent,
  SeriesEventFields,
} from "./seriesEdit"

// Two devices can each start a part on the same day. The dates of both then have the same
// names, and nothing stored says which part a mark or a changed date is about. So the one
// that the student edits first leaves the family and becomes a series of its own. The first
// series cannot, because its id is the name of the family: the other part leaves instead.

export type LeavingStep =
  | { hide: DateOf }
  | { tasksOf: string; to: string }
  | { event: SeriesEvent; fields: Partial<SeriesEventFields> }

const endBy = (repeat: Repeat, last: Day): Repeat =>
  repeat.until && repeat.until <= last ? repeat : { ...repeat, until: last }

/** Its rule has no day before the next part: it has no name in common with the others. */
const isEmpty = ({ repeat, first, last }: Series<SeriesEvent>) =>
  daysOfRule(repeat, first, last).next().done === true

/** The next part that must leave before the open one is edited. */
function partToLeave(
  { series }: DateOfSeries,
  all: readonly Series<SeriesEvent>[],
): Series<SeriesEvent> | undefined {
  const start = startOf(series)
  const others = all.filter(
    (other) =>
      other !== series &&
      other.family === series.family &&
      startOf(other) === start,
  )
  const starts = series.starts.filter((day) => day === start).length
  if (starts - others.filter(isEmpty).length < 2) return undefined
  return series.event.id === series.family
    ? others.find((other) => !isEmpty(other))
    : series
}

/** In an order where every device shows the same calendar after each step. */
function stepsOf(
  part: Series<SeriesEvent>,
  opened: DateOfSeries,
  { all, content }: Pick<Found, "all" | "content">,
  isDeletion: boolean,
): LeavingStep[] {
  const { event, family, first, last } = part
  const start = startOf(part)
  const nameIn = (day: Day): DateOf => ({ event: event.id, day })

  const removed = content.marks.flatMap(({ date, hidden }) =>
    hidden && date.event === family && date.day >= start ? [date.day] : [],
  )
  const changed = changedOf(part)
  const hidden = new Set([...removed, ...changed.map(({ day }) => day)])
  // One that both hold goes with the part that is changed, and stays when it is deleted.
  const taken = changed.filter((date) => {
    const isShared = all.some(
      (other) =>
        other !== part &&
        other.changed.some(({ event: one }) => one === date.event),
    )
    const isOfOpened = !isDeletion || date.event === opened.own
    return !isShared || isOfOpened === (part === opened.series)
  })

  // The tasks of a series show on its first date, and must stay there when that date goes
  // with another one. Those of this part too: for one record, neither family gives it.
  const moved = all.flatMap((one): LeavingStep[] => {
    const event = firstChangedOf(one)
    const isTaken = taken.some((date) => date.event === event)
    return event && (isTaken || one === part)
      ? [{ tasksOf: one.event.id, to: event.id }]
      : []
  })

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
    ...moved,
    ...taken.flatMap((date): LeavingStep[] => [
      { hide: { event: family, day: date.day } },
      { event: date.event, fields: { partOf: nameIn(date.day) } },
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

/** The open date, once no other part has the names of its series. */
export function openForEdit({
  content,
  open,
  edit,
  clock,
}: SeriesEditInput): { found: Found; steps: LeavingStep[] } | null {
  const steps: LeavingStep[] = []
  let found = findOpenDate(content, open, clock)
  while (found) {
    const { opened, all, content: current } = found
    if (!opened.series) break
    const part = partToLeave(opened, all)
    if (!part) break
    const next = stepsOf(part, opened, found, edit.do === "delete")
    steps.push(...next)
    found = findOpenDate(next.reduce(take, current), open, clock)
  }
  return found && { found, steps }
}
