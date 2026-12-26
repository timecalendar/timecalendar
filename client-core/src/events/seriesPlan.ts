import type { SeriesChange } from "./changedSeries"
import { dateOn } from "./dates"
import type { Day } from "./days"
import { readDateOf, type Series } from "./families"
import { type LeavingStep, openForEdit } from "./leavingPart"
import {
  changedOf,
  type DateOfSeries,
  dayBefore,
  firstChangedOf,
  type Found,
  givenBySeries,
  hasBefore,
  isAboutTasks,
  type LoneEvent,
  numberOf,
  previousOf,
  startOf,
  timeNow,
} from "./openDate"
import type { DateOf } from "./repeat"
import type {
  SeriesAnswer,
  SeriesContent,
  SeriesEdit,
  SeriesEditInput,
  SeriesEvent,
  SeriesEventFields,
  SeriesIds,
  SeriesPlan,
  SeriesWrite,
} from "./seriesEdit"
import { considerEdit, type SeriesQuestion } from "./seriesQuestion"
import {
  deleteMovedTasks,
  fieldsOf,
  isSame,
  SeriesWrites,
} from "./seriesWrites"
import {
  isSameTime,
  isShownBy,
  newNameOf,
  readFirstRule,
  readForm,
  timeAfter,
  timeOf,
  timeOfSeries,
} from "./typedChange"
import type { ZoneClock } from "./zones"

// What each answer writes: D03 of docs/projects/repeating-events. In the order in which
// the other devices must receive it, so that no date is missing or comes back when a
// message stops between two records.

type Texts = ReturnType<typeof readForm>["texts"]

type Context = Omit<Found, "opened"> & {
  clock: ZoneClock
  ids: SeriesIds
  writes: SeriesWrites
}

const TEXTS = ["title", "color", "location", "description"] as const

const nameIn = ({ family }: Series<SeriesEvent>, day: Day): DateOf => ({
  event: family,
  day,
})

const deleteSeries = (series: Series<SeriesEvent>, { writes }: Context) =>
  writes.deleteEvent(series.event, nameIn(series, startOf(series)))

/** The last day of a series becomes the one before this date. */
function endBefore(series: Series<SeriesEvent>, day: Day, { writes }: Context) {
  const { repeat } = series
  const until = dayBefore(series, day)
  if (repeat.until && repeat.until <= until) return
  // A part whose first date comes after the next part shows nothing. No end can say so,
  // and what was typed on it stays: it shows again once the next part is gone.
  if (until < repeat.from) return
  writes.changeEvent(series.event, { repeat: { ...repeat, until } }, "student")
}

/** Without its next part, a series would show the dates of that part again. */
function endPrevious(family: string, start: Day, context: Context) {
  for (const series of previousOf(family, start, context.all))
    endBefore(series, start, context)
}

/**
 * The marks of the removed dates that a series covers, once nothing else covers them. Not of
 * one that an event of its own holds: another device can delete that event alone.
 */
function showHiddenDates(
  series: Series<SeriesEvent>,
  { content, writes }: Context,
) {
  const isHeld = (day: Day) =>
    content.events.some(
      ({ repeat, partOf }) =>
        !repeat && isSame(readDateOf(partOf), nameIn(series, day)),
    )
  writes.showDates(series.family, (day) => {
    const number = numberOf(series, day)
    return number >= series.first && number <= series.last && !isHeld(day)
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

const dayOfStart = ({ time }: SeriesEvent) =>
  time.startsAt.toISOString().slice(0, 10)

/**
 * "Jamais" on the first date keeps its event, and the date can be another event already: on
 * a device that had not received it. Then the two show.
 */
function isKeptBeside(event: SeriesEvent, { content }: Context): boolean {
  const date = readDateOf(event.partOf)
  if (!date) return false
  return content.events.some((one) => {
    if (one.id === event.id || one.repeat) return false
    // The first series has no name left, and its days can have moved.
    if (one.id === date.event)
      return [date.day, dayOfStart(event)].includes(dayOfStart(one))
    return isSame(readDateOf(one.partOf), date)
  })
}

/** An event that shows once. */
function planLoneEvent(
  { event, unsure, shared }: LoneEvent,
  edit: SeriesEdit,
  context: Context,
): SeriesPlan | null {
  const { writes, clock } = context
  // A series would show that date again: its mark may never have arrived.
  const hidden = unsure ?? shared
  if (edit.do === "delete") {
    const partOf = event.repeat ? readDateOf(event.partOf) : null
    if (partOf) endPrevious(partOf.event, partOf.day, context)
    if (hidden) writes.hideDate(hidden)
    // That one stays for the date, and its series gives it again when "Jamais" is taken back.
    else if (!partOf && isKeptBeside(event, context)) writes.freeDate(event)
    writes.deleteEvent(event)
    return writes.finish(null, null)
  }
  // Its rule is not understood, and must not be replaced by accident.
  if (event.repeat) return null
  if (edit.do === "own") {
    writes.changeEvent(event, readExam(edit), "student")
    return writes.finish(event.id, event.time.startsAt)
  }
  const { texts, time, onForm } = readForm(edit.form)
  const fields: Partial<SeriesEventFields> = { ...texts }
  let { startsAt } = time ? onForm : event.time
  if (time) fields.time = onForm
  if (edit.repeat) {
    const first = readFirstRule(event, onForm, edit.repeat, clock)
    if (!first) return null
    if (hidden) writes.hideDate(hidden)
    writes.keepIdOf(event)
    fields.time = first.time
    startsAt = first.startsAt
    fields.partOf = beginFamily(event, first.repeat.from, context)
    fields.repeat = first.repeat
  }
  writes.changeEvent(event, fields, "student")
  return writes.finish(event.id, startsAt)
}

const readExam = ({ exam }: Extract<SeriesEdit, { do: "own" }>) =>
  exam === undefined ? {} : { exam }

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
    return own.id
  }
  return writes.createChangedDate(
    nameIn(series, day),
    { ...series.event, time: timeOf(givenBySeries(opened)) },
    typed,
    { hasTasks: isAboutTasks(opened, "this") },
  )
}

/**
 * The open date takes the place of another one, that a new rule gives. Its undo leaves
 * nothing there: the old rule does not give that date.
 */
const replaceDate = (
  opened: DateOfSeries,
  { series, name }: { series: Series<SeriesEvent>; name: Day },
  typed: Partial<SeriesEventFields>,
  { writes }: Context,
): string =>
  writes.createChangedDate(
    nameIn(series, name),
    {
      ...opened.series.event,
      time: timeOf(dateOn(series, numberOf(series, name))),
    },
    typed,
    { hasTasks: isAboutTasks(opened, "this"), isNew: true },
  )

function deleteThis(opened: DateOfSeries, context: Context) {
  const { series, day, own } = opened
  const { writes } = context
  const date = nameIn(series, day)
  // Before the date goes: the next one would show them.
  if (isAboutTasks(opened, "this")) writes.deleteTasks(series.event.id)
  if (own) {
    writes.hideDate(date)
    writes.deleteEvent(own)
  } else writes.hideDate(date)
}

function deleteFollowing(opened: DateOfSeries, context: Context) {
  const { series, day } = opened
  const { writes } = context
  if (isAboutTasks(opened, "following")) writes.deleteTasks(series.event.id)
  const changed = changedOf(series).filter((date) => date.day >= day)
  endBefore(series, day, context)
  const days = new Set(changed.map((date) => date.day))
  writes.showDates(series.family, (name) => days.has(name))
  for (const { event } of changed) writes.deleteEvent(event)
}

function deleteAll({ series }: DateOfSeries, context: Context) {
  const { writes } = context
  const changed = changedOf(series)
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
  const start = startOf(series)
  if (own || hasBefore(opened)) {
    const id = changeThis(opened, typed, context)
    // Those of a date that shows no more.
    if (isAboutTasks(opened, "following"))
      writes.moveTasks(series.event.id, id, false)
    if (hasBefore(opened)) {
      endBefore(series, day, context)
      return id
    }
    endPrevious(series.family, start, context)
    deleteSeries(series, context)
    // After the deletion: until then, the series would show them again.
    showHiddenDates(series, context)
    return id
  }
  endPrevious(series.family, start, context)
  // A part names its first date, which can be a removed one before the open date.
  const partOf =
    start !== day && series.event.partOf ? { partOf: nameIn(series, day) } : {}
  writes.changeEvent(
    series.event,
    { ...typed, ...partOf, repeat: null },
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
  const { onForm, isRepetitionNew } = change
  const after = change[answer]
  if (!after) return null
  const next = {
    ...after,
    event: { ...series.event, ...texts, repeat: after.repeat },
  }

  // All of this before the series changes, so that no date is missing meanwhile.
  const isOnForm = isShownBy(next, onForm, isRepetitionNew ? undefined : day)
  const name = newNameOf(opened, change, next)
  const typed = { ...texts, time: onForm }
  let kept: string | null = null
  if (own) {
    if (name) writes.freeDate(own)
    const partOf = name && nameIn(series, name)
    writes.changeEvent(own, { ...typed, ...(partOf && { partOf }) }, "student")
  } else if (!isOnForm) {
    kept = name
      ? replaceDate(opened, { series: next, name }, typed, context)
      : changeThis(opened, typed, context)
  }

  let { id } = series.event
  if (answer === "following") {
    id = writes.createEvent({
      ...fieldsOf(next.event),
      time: timeOfSeries(next),
      partOf: nameIn(series, startOf(next)),
    })
    if (isAboutTasks(opened, answer))
      writes.moveTasks(series.event.id, id, false)
  } else {
    const isTimeChanged =
      change.hours !== null || next.repeat.from !== series.repeat.from
    writes.changeEvent(
      series.event,
      {
        ...texts,
        ...(isTimeChanged && { time: timeOfSeries(next) }),
        // A part names its first date, which can be an earlier one now.
        ...(series.event.partOf && { partOf: nameIn(series, startOf(next)) }),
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
  const time = timeAfter(event, day, { series, next })
  return {
    ...Object.fromEntries(kept.map((name) => [name, texts[name]])),
    ...(time && { time }),
  }
}

const isOffered = (question: SeriesQuestion, answer: SeriesAnswer) =>
  question.ask === "choose"
    ? question.answers.some((one) => one.answer === answer)
    : question.answer === answer

type Answered = { question: SeriesQuestion; answer: SeriesAnswer }

function planOpenDate(
  found: Found,
  { edit, clock }: Pick<SeriesEditInput, "edit" | "clock">,
  { question: asked, answer }: Answered,
  ids: SeriesIds,
): SeriesPlan | null {
  const { opened, all, content } = found
  const { question, change } = considerEdit(found, edit, clock)
  if (!question || !isSame(question, asked) || !isOffered(question, answer))
    return null
  const writes = new SeriesWrites(content, ids)
  const context: Context = { content, all, clock, ids, writes }
  if (!opened.series) return planLoneEvent(opened, edit, context)
  // An event of its own takes them first: the edit can make another date the first one.
  const first = firstChangedOf(opened.series)
  if (first && !(edit.do === "delete" && answer === "all"))
    writes.moveTasks(opened.series.event.id, first.id)
  if (edit.do === "own") {
    const id = changeThis(opened, readExam(edit), context)
    return writes.finish(id, timeNow(opened).startsAt)
  }
  if (edit.do === "delete") {
    if (answer === "this") deleteThis(opened, context)
    else if (answer === "following") deleteFollowing(opened, context)
    else deleteAll(opened, context)
    return writes.finish(null, null)
  }
  const { texts, onForm } = readForm(edit.form)
  const typed = { ...texts, time: onForm }
  const { startsAt } = onForm
  if (!change)
    return writes.finish(stopRepeating(opened, typed, context), startsAt)
  if (answer === "this") {
    const { series, own } = opened
    const isSaved =
      Object.keys(texts).length === 0 && isSameTime(timeNow(opened), onForm)
    if (isSaved)
      return {
        writes: [],
        undo: [],
        event: (own ?? series.event).id,
        startsAt,
      }
    return writes.finish(changeThis(opened, typed, context), startsAt)
  }
  const event = changeSeveral(opened, change, { answer, texts }, context)
  return event === null ? null : writes.finish(event, startsAt)
}

function leave(
  steps: readonly LeavingStep[],
  content: SeriesContent,
  ids: SeriesIds,
): SeriesWrite[] {
  const writes = new SeriesWrites(content, ids)
  for (const step of steps)
    if ("hide" in step) writes.hideDate(step.hide)
    else if ("tasksOf" in step) writes.moveTasks(step.tasksOf, step.to)
    // Nobody typed this: a rule typed on another device wins over it.
    else writes.changeEvent(step.event, step.fields, "repair")
  return writes.finish(null, null).writes
}

/**
 * What an edit writes, with the question that `questionOfSeriesEdit` gave and the answer
 * of the student, or the one of the question when there is nothing to choose. Null when
 * nothing can be written, or when the content changed and the question is another one
 * now: ask it again.
 */
export function planSeriesEdit({
  question,
  answer,
  ids,
  ...input
}: SeriesEditInput & Answered & { ids: SeriesIds }): SeriesPlan | null {
  const opened = openForEdit(input)
  const plan =
    opened &&
    planOpenDate(
      opened.found,
      { edit: opened.edit, clock: input.clock },
      { question, answer },
      ids,
    )
  if (!plan || plan.writes.length === 0) return plan
  // Not in the undo: a part that left its family shows the same dates.
  const left = leave(opened.steps, input.content, ids)
  return { ...plan, writes: deleteMovedTasks([...left, ...plan.writes]) }
}
