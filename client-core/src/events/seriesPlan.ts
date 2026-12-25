import { type Day, dayOfNumber } from "./days"
import { gives, nameOf, readDateOf, type Series } from "./families"
import {
  type DateOfSeries,
  dayBefore,
  findOpenDate,
  givenBySeries,
  hasBefore,
  isStartShared,
  numberOf,
  previousOf,
  startOf,
} from "./openDate"
import { type DateOf, daysOfRule } from "./repeat"
import type {
  SeriesAnswer,
  SeriesContent,
  SeriesEdit,
  SeriesEditInput,
  SeriesEvent,
  SeriesEventFields,
  SeriesIds,
  SeriesPlan,
} from "./seriesEdit"
import { considerEdit, type SeriesQuestion } from "./seriesQuestion"
import { fieldsOf, isSame, SeriesWrites } from "./seriesWrites"
import {
  dateIn,
  isSameTime,
  isShownBy,
  readFirstRule,
  type SeriesChange,
  timeOf,
  timeOfSeries,
  typedTimeOf,
} from "./typedChange"
import type { ZoneClock } from "./zones"

// What each answer writes: D03 of docs/projects/repeating-events. In the order in which
// the other devices must receive it, so that no date is missing or comes back when a
// message stops between two records.

type Change = Extract<SeriesEdit, { do: "change" }>
type Texts = NonNullable<Change["texts"]>

type Context = {
  content: SeriesContent
  all: Series<SeriesEvent>[]
  clock: ZoneClock
  ids: SeriesIds
  writes: SeriesWrites
}

const TEXTS = ["title", "color", "location", "description"] as const

const nameIn = ({ family }: Series<SeriesEvent>, day: Day): DateOf => ({
  event: family,
  day,
})

/**
 * The other series that show the same dates, because two devices each started a part on
 * the same day. A mark or a later part hides the dates of both, so theirs are kept apart.
 */
const othersOn = (series: Series<SeriesEvent>, { all }: Context) =>
  all.filter(
    (other) =>
      other !== series &&
      other.family === series.family &&
      startOf(other) === startOf(series),
  )

/** Whether hiding this date would hide the one of another series. */
const isDateShared = (
  { series }: DateOfSeries,
  day: Day,
  context: Context,
): boolean => othersOn(series, context).some((other) => gives(other, day))

function keepDateOfOthers({ series, day }: DateOfSeries, context: Context) {
  const { writes } = context
  for (const other of othersOn(series, context)) {
    const date = dateIn(other, day)
    if (!date) continue
    const id = writes.createChangedDate(
      nameIn(other, day),
      { ...other.event, time: timeOf(date) },
      {},
    )
    if (!hasBefore({ series: other, day, own: null }))
      writes.moveTasks(other.event.id, id)
  }
}

function cutOthers(opened: DateOfSeries, context: Context) {
  for (const other of othersOn(opened.series, context)) {
    const first = numberOf(other, opened.day)
    const from = daysOfRule(other.repeat, first, other.last).next().value
    if (from === undefined) continue
    const repeat = { ...other.repeat, from: dayOfNumber(from) }
    context.writes.createSeries({
      ...fieldsOf(other.event),
      repeat,
      time: timeOfSeries({ ...other, repeat, first }),
      partOf: nameIn(other, opened.day),
    })
  }
}

/** Its changed dates, but for those that another series still holds. */
const changedOf = (series: Series<SeriesEvent>, { all }: Context) =>
  series.changed.flatMap(({ event, day }) =>
    day !== null &&
    !all.some(
      (other) =>
        other !== series && other.changed.some((date) => date.event === event),
    )
      ? [{ event, day }]
      : [],
  )

const deleteSeries = (
  series: Series<SeriesEvent>,
  { writes }: Context,
  isEmptied = false,
) =>
  writes.deleteEvent(series.event, {
    partOf: nameIn(series, startOf(series)),
    isEmptied,
  })

/** The last day of a series becomes the one before this date. */
function endBefore(series: Series<SeriesEvent>, day: Day, context: Context) {
  const { repeat } = series
  const until = dayBefore(series, day)
  if (repeat.until && repeat.until <= until) return
  // Its first date comes after the next part: it shows nothing, and no end can say so.
  if (until < repeat.from) deleteSeries(series, context)
  else
    context.writes.changeEvent(
      series.event,
      { repeat: { ...repeat, until } },
      "student",
    )
}

/** Without its next part, a series would show the dates of that part again. */
function endPrevious(family: string, start: Day, context: Context) {
  for (const series of previousOf(family, start, context.all))
    endBefore(series, start, context)
}

/** The marks of the dates that a series covers, once nothing else covers them. */
function showHiddenDates(series: Series<SeriesEvent>, { writes }: Context) {
  if (isStartShared(series, startOf(series))) return
  writes.showDates(series.family, (day) => {
    const number = numberOf(series, day)
    return number >= series.first && number <= series.last
  })
}

/**
 * An event that starts to repeat begins a new family. With its `partOf`, it would hide
 * the old series from that date on, or end where the next part starts.
 */
function beginFamily(
  { id }: SeriesEvent,
  from: Day,
  { content, ids }: Context,
): DateOf | null {
  // The first series of a family that lost its rule: later parts and changed dates still
  // name it, and would cut the new rule. The new family then has a name of its own.
  const isNamed =
    content.events.some(({ partOf }) => readDateOf(partOf)?.event === id) ||
    content.marks.some(({ date, hidden }) => hidden && date.event === id)
  return isNamed ? { event: ids.newId(), day: from } : null
}

/** An event that shows once. */
function planLoneEvent(
  event: SeriesEvent,
  edit: SeriesEdit,
  context: Context,
): SeriesPlan | null {
  const { writes, clock } = context
  if (edit.do === "delete") {
    const partOf = event.repeat ? readDateOf(event.partOf) : null
    if (partOf) endPrevious(partOf.event, partOf.day, context)
    writes.deleteEvent(event)
    return writes.finish(null)
  }
  // Its rule is not understood, and must not be replaced by accident.
  if (event.repeat) return null
  if (edit.do === "own") {
    writes.changeEvent(event, readExam(edit), "student")
    return writes.finish(event.id)
  }
  const fields: Partial<SeriesEventFields> = { ...edit.texts }
  if (edit.time) fields.time = edit.time.after
  if (edit.repeat) {
    const { time } = fields
    const first = readFirstRule(event, { time, rule: edit.repeat }, clock)
    if (!first) return null
    fields.time = first.time
    fields.partOf = beginFamily(event, first.repeat.from, context)
    fields.repeat = first.repeat
  }
  writes.changeEvent(event, fields, "student")
  return writes.finish(event.id)
}

const readExam = ({ exam }: Extract<SeriesEdit, { do: "own" }>) =>
  exam === undefined ? {} : { exam }

/**
 * The tasks of a series show on its first date. An event of its own takes them, but for a
 * new rule that still gives this date.
 */
function keepTasksOfFirst(
  series: Series<SeriesEvent>,
  next: Series<SeriesEvent> | null,
  { writes }: Context,
) {
  const first = series.changed.find(
    ({ event, day }) => day && !hasBefore({ series, day, own: event }),
  )
  if (first?.day && !(next && gives(next, first.day)))
    writes.moveTasks(series.event.id, first.event.id)
}

/** The open date alone becomes an event of its own, if it is not one yet. */
function changeThis(
  opened: DateOfSeries,
  typed: Partial<SeriesEventFields>,
  context: Context,
): string {
  const { series, day, own } = opened
  const { writes } = context
  if (own) {
    writes.changeEvent(own, typed, "student")
    if (!hasBefore(opened)) keepTasksOfFirst(series, null, context)
    return own.id
  }
  const id = writes.createChangedDate(
    nameIn(series, day),
    { ...series.event, time: timeOf(givenBySeries(opened)) },
    typed,
  )
  keepDateOfOthers(opened, context)
  // The tasks that name the series show on its first date.
  if (!hasBefore(opened)) writes.moveTasks(series.event.id, id)
  return id
}

function deleteThis(opened: DateOfSeries, context: Context) {
  const { series, day, own } = opened
  const { writes } = context
  const date = nameIn(series, day)
  // Two devices can each have made an event of this date: the other one keeps the tasks.
  const isLeft = series.changed.some(
    (one) => one.day === day && one.event !== own,
  )
  // Before the date goes: the next one would show them.
  if (!isLeft && !hasBefore(opened)) writes.deleteTasks(series.event.id)
  if (own) {
    writes.hideDate(date)
    writes.deleteEvent(own)
  } else if (isDateShared(opened, day, context)) {
    keepDateOfOthers(opened, context)
    writes.undoWithEvent(date, {
      ...series.event,
      time: timeOf(givenBySeries(opened)),
    })
  } else writes.hideDate(date)
}

function deleteFollowing({ series, day }: DateOfSeries, context: Context) {
  const { writes } = context
  const changed = changedOf(series, context).filter((date) => date.day >= day)
  endBefore(series, day, context)
  const days = new Set(changed.map((date) => date.day))
  writes.showDates(series.family, (name) => days.has(name))
  for (const { event } of changed) writes.deleteEvent(event)
}

function deleteAll({ series }: DateOfSeries, context: Context) {
  const { writes } = context
  const changed = changedOf(series, context)
  endPrevious(series.family, startOf(series), context)
  // The series before it can be made longer one day, and must show these dates then.
  const days = new Set(changed.map(({ day }) => day))
  writes.showDates(series.family, (name) => days.has(name))
  // Before its changed dates, which hide the ones that it gives.
  deleteSeries(series, context)
  for (const { event } of changed) writes.deleteEvent(event)
}

/** "Jamais": the open date and the earlier ones stay. */
function stopRepeating(
  opened: DateOfSeries,
  typed: Partial<SeriesEventFields>,
  context: Context,
): string {
  const { series, day, own } = opened
  const { writes } = context
  if (hasBefore(opened)) {
    const id = changeThis(opened, typed, context)
    endBefore(series, day, context)
    return id
  }
  // A series that lost its rule still hides the date that its `partOf` names, which is not
  // always the open one: another series can show it.
  const start = startOf(series)
  if (
    own ||
    isDateShared(opened, day, context) ||
    isDateShared(opened, start, context)
  ) {
    const id = changeThis(opened, typed, context)
    endPrevious(series.family, start, context)
    deleteSeries(series, context, true)
    // After the deletion: until then, the series would show them again.
    showHiddenDates(series, context)
    return id
  }
  endPrevious(series.family, start, context)
  // A part names its first date, which can be a removed one before the open date.
  const partOf =
    start !== day && series.event.partOf ? { partOf: nameIn(series, day) } : {}
  const time = timeOf(givenBySeries(opened))
  writes.changeEvent(
    series.event,
    { time, ...typed, ...partOf, repeat: null },
    "student",
  )
  showHiddenDates(series, context)
  return series.event.id
}

/** Changes the series, whole or from the open date on, and what follows it. */
function changeSeveral(
  opened: DateOfSeries,
  change: SeriesChange,
  { answer, texts }: { answer: "following" | "all"; texts: Texts },
  context: Context,
): string | null {
  const { series, day, own } = opened
  const { writes } = context
  const { time, onForm, isRepetitionNew } = change
  const after = change[answer]
  if (!after) return null
  const next = {
    ...after,
    event: { ...series.event, ...texts, repeat: after.repeat },
  }

  // All of this before the series changes, so that no date is missing meanwhile.
  const isOnForm = isShownBy(next, onForm, isRepetitionNew ? undefined : day)
  const kept =
    own || isOnForm
      ? null
      : changeThis(opened, { ...texts, time: onForm }, context)
  if (own)
    writes.changeEvent(own, { ...texts, ...(time && { time }) }, "student")
  if (own && time && isRepetitionNew && !change.isTimeLeft && isOnForm) {
    // The new rule gives this day too, and the open date is already there.
    const name = nameOf(next.repeat, change.day)
    if (!isDateShared(opened, name, context))
      writes.hideDate(nameIn(series, name))
  }

  let { id } = series.event
  if (answer === "following") {
    cutOthers(opened, context)
    id = writes.createSeries({
      ...fieldsOf(next.event),
      time: timeOfSeries(next),
      partOf: nameIn(series, day),
    })
  } else {
    keepTasksOfFirst(series, next, context)
    const isTimeChanged =
      change.hours !== null || next.repeat.from !== series.repeat.from
    writes.changeEvent(
      series.event,
      {
        ...texts,
        ...(isTimeChanged && { time: timeOfSeries(next) }),
        repeat: next.repeat,
      },
      "student",
    )
  }

  for (const { event, day: name } of series.changed)
    if (name !== null && event !== own && (answer === "all" || name >= day))
      writes.changeEvent(
        event,
        followSeries(event, name, { series, next, texts }),
        "repair",
      )

  return own?.id ?? kept ?? id
}

/**
 * What a changed date takes from the series: the fields that the student changed, where
 * it still had the value of the series.
 */
function followSeries(
  event: SeriesEvent,
  day: Day,
  {
    series,
    next,
    texts,
  }: {
    series: Series<SeriesEvent>
    next: Series<SeriesEvent>
    texts: Texts
  },
): Partial<SeriesEventFields> {
  const kept = TEXTS.filter(
    (name) => texts[name] !== undefined && event[name] === series.event[name],
  )
  const before = dateIn(series, day)
  const after = dateIn(next, day)
  return {
    ...Object.fromEntries(kept.map((name) => [name, texts[name]])),
    ...(before &&
      after &&
      isSameTime(event.time, before) && {
        time: timeOf(after),
      }),
  }
}

const isOffered = (question: SeriesQuestion, answer: SeriesAnswer) =>
  question.ask === "choose"
    ? question.answers.includes(answer)
    : question.answer === answer

/**
 * What an edit writes, with the question that `questionOfSeriesEdit` gave and the answer
 * of the student, or the one of the question when there is nothing to choose. Null when
 * nothing can be written, or when the content changed and the question is another one
 * now: ask it again.
 */
export function planSeriesEdit({
  content,
  open,
  edit,
  question: asked,
  answer,
  clock,
  ids,
}: SeriesEditInput & {
  question: SeriesQuestion
  answer: SeriesAnswer
  ids: SeriesIds
}): SeriesPlan | null {
  const found = findOpenDate(content, open, clock)
  if (!found) return null
  const { opened, all } = found
  const { question, change } = considerEdit(found, edit, clock)
  if (!question || !isSame(question, asked) || !isOffered(question, answer))
    return null
  const writes = new SeriesWrites(content, ids)
  const context: Context = { content, all, clock, ids, writes }
  if (!opened.series) return planLoneEvent(opened.event, edit, context)
  if (edit.do === "own")
    return writes.finish(changeThis(opened, readExam(edit), context))
  if (edit.do === "delete") {
    if (answer === "this") deleteThis(opened, context)
    else if (answer === "following") deleteFollowing(opened, context)
    else deleteAll(opened, context)
    return writes.finish(null)
  }
  const { texts = {} } = edit
  const time = typedTimeOf(edit.time)
  const typed = { ...texts, ...(time && { time }) }
  if (!change) return writes.finish(stopRepeating(opened, typed, context))
  if (answer === "this")
    return writes.finish(
      Object.keys(typed).length > 0
        ? changeThis(opened, typed, context)
        : open.event,
    )
  const event = changeSeveral(opened, change, { answer, texts }, context)
  return event === null ? null : writes.finish(event)
}
