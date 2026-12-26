import { type AnswerDates, datesDeleted, datesOfAnswer } from "./answerDates"
import { datesBetween, datesOfName, findDate } from "./dates"
import { DAY_MS, dayOfNumber, numberOfDay } from "./days"
import {
  type DatedContent,
  type DatedEvent,
  familyOf,
  type OpenContent,
  openContent,
  readDateOf,
  type ShownDate,
} from "./families"
import { startOf } from "./openDate"
import type { DateOf } from "./repeat"
import type {
  OpenDate,
  SeriesAnswer,
  SeriesContent,
  SeriesEdit,
  SeriesEvent,
  SeriesIds,
  SeriesPlan,
} from "./seriesEdit"
import { planSeriesEdit } from "./seriesPlan"
import { questionOfSeriesEdit, type SeriesQuestion } from "./seriesQuestion"
import type { ZoneClock } from "./zones"

// From the date on screen to an edit that can be written. The content can change at any
// moment: before the question, and while it is open.

/** How an app reads the clock, and the days that the student sees. */
export type StudentClock = {
  clock: ZoneClock
  isSameDay: (a: Date, b: Date) => boolean
}

/**
 * A date as a screen shows it. Its name says which date it is: `family`, the first series
 * of its family, and the day of `open`. Nothing else tells it later: an edit elsewhere can
 * give its event to another date, or take it out of its family. An event that shows once
 * has no day, and its id is its name: `family` is that id.
 */
export type SeenDate = {
  open: OpenDate
  family: string
  /** When it started on the screen. */
  shownAt: Date
}

/** What the student does, and on which date. */
export type SeriesRequest = SeenDate & { edit: SeriesEdit }

/** What a screen keeps of a date that it shows. */
export const seenOf = <E extends DatedEvent>({
  event,
  day,
  startsAt,
}: ShownDate<E>): SeenDate => ({
  open: { event: event.id, day },
  family: day === null ? event.id : familyOf(event),
  shownAt: startsAt,
})

/** A question and all that it says, from the same content. */
export type AskedQuestion = {
  question: SeriesQuestion
  /** When it was asked: what is over is counted at that moment. */
  at: Date
  /** The start of the open date. */
  date: Date
  /** What each answer is about. */
  dates: Partial<Record<SeriesAnswer, AnswerDates>>
  /** What "Jamais" deletes, without the open date nor those that stay. */
  deleted: AnswerDates | null
}

const ANSWERS = ["this", "following", "all"] as const

const answersOf = (question: SeriesQuestion): readonly SeriesAnswer[] =>
  question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]

/** The name of a date. Null for an event that shows once, and for a rule not understood. */
function nameOfDate({ event, day }: ShownDate<DatedEvent>): DateOf | null {
  if (day !== null) return { event: familyOf(event), day }
  return event.repeat ? null : readDateOf(event.partOf)
}

/**
 * The name to look for. An event that showed once had none: the day where it starts to
 * repeat gives one to its first date, and a later change of the series keeps it.
 */
function nameNow<E extends DatedEvent>(
  { series }: OpenContent<E>,
  { open, family, shownAt }: SeenDate,
): DateOf | null {
  if (open.day !== null) return { event: family, day: open.day }
  const own = series.find(({ event }) => event.id === open.event)
  if (!own) return null
  const day = dayOfNumber(
    Math.floor(own.clock.shownAt(shownAt.getTime()) / DAY_MS),
  )
  return startOf(own) === day ? { event: own.family, day } : null
}

/**
 * An event showed once, then repeated, and its date was removed: "Jamais" can leave the
 * event with another date of that time. The mark of its first date says so, and it stays
 * when it hides nothing any more.
 */
const wasRemoved = (
  { marks }: DatedContent<DatedEvent>,
  { open, shownAt }: SeenDate,
  name: DateOf | null,
) =>
  marks.some(
    ({ date: { event, day } }) =>
      event === open.event &&
      // The zone of a rule that is gone is not known.
      Math.abs(numberOfDay(day) - Math.floor(shownAt.getTime() / DAY_MS)) <=
        1 &&
      // A first date with a task has one too.
      !(event === name?.event && day === name.day),
  )

/**
 * The guard of `findShown`: whether a date is the one of the screen. It has the same name,
 * or no name any more, and is then the same event at the same moment.
 */
function isSeen<E extends DatedEvent>(
  content: DatedContent<E>,
  date: ShownDate<E>,
  name: DateOf | null,
  seen: SeenDate,
): boolean {
  const isItself = date.event.id === seen.open.event
  const isThen = isItself && date.startsAt.getTime() === seen.shownAt.getTime()
  if (seen.open.day === null) {
    if (!isThen && wasRemoved(content, seen, name)) return false
    if (isItself && !date.event.repeat) return true
  }
  const own = nameOfDate(date)
  if (!own) return isThen
  return own.event === name?.event && own.day === name.day
}

/**
 * The date of the screen, where it is now, or nothing: every screen and every write asks
 * it here. A date that is gone by mistake costs one tap, and a text on another date costs
 * more: whatever finds a date, `isSeen` has the last word.
 */
export function findShown<E extends DatedEvent>(
  content: DatedContent<E>,
  seen: SeenDate,
  { clock }: Pick<StudentClock, "clock">,
): ShownDate<E> | null {
  const { event } = seen.open
  const opened = openContent(content, clock)
  const name = nameNow(opened, seen)
  const own = content.events.find(({ id }) => id === event)
  // An event that left its family took its dates with it. The name is then the one of a
  // date of another part.
  const isOfFamily = !own || familyOf(own) === name?.event
  const named = name && isOfFamily ? datesOfName(opened, name) : []
  const [other, ...others] = named
  // Two devices edited it without knowing: nobody can say which one it is. When a part is
  // gone, an undo gives its dates back to the first series, and another part can be the
  // one of the other device.
  const isSure =
    others.length === 0 &&
    (own || event === name?.event || other?.event.id === name?.event)
  const date =
    named.find((one) => one.event.id === event) ??
    (isSure ? other : undefined) ??
    opened.alone.find((one) => one.event.id === event)
  return date && isSeen(content, date, name, seen) ? date : null
}

/** The open date for an edit: it can be in another event since. */
export const followDate = (
  open: OpenDate,
  { event, day }: ShownDate<SeriesEvent>,
): OpenDate => (open.day === null ? open : { event: event.id, day })

/** Null when the edit cannot be written: often, the date shows no more. */
export function askAbout(
  content: SeriesContent,
  request: SeriesRequest,
  student: StudentClock,
  at: Date,
): AskedQuestion | null {
  const { clock, isSameDay } = student
  const shown = findShown(content, request, student)
  if (!shown) return null
  const open = followDate(request.open, shown)
  const input = { open, edit: request.edit, content, clock }
  const question = questionOfSeriesEdit(input)
  if (!question) return null
  const date = shown.startsAt
  // Deleted without a word, it must be on the day that the student saw.
  const isUnseen = request.edit.do === "delete" && question.ask === "nothing"
  if (isUnseen && !isSameDay(date, request.shownAt)) return null
  const dates: AskedQuestion["dates"] = {}
  for (const answer of answersOf(question)) {
    const about = datesOfAnswer({ ...input, now: at }, answer)
    if (about) dates[answer] = about
  }
  const isStop =
    question.ask === "confirm" && question.sentence === "deleteFollowing"
  const deleted = isStop ? datesDeleted({ ...input, now: at }) : null
  return { question, at, date, dates, deleted }
}

/** Whether both name the same days. `planSeriesEdit` compares the questions themselves. */
export function saysSameDates(
  a: AskedQuestion,
  b: AskedQuestion,
  { isSameDay }: StudentClock,
): boolean {
  const isSameAnswer = (
    one: AnswerDates | null = null,
    other: AnswerDates | null = null,
  ) => {
    if (!one || !other) return one === other
    const [last, otherLast] = [one.last, other.last]
    return (
      isSameDay(one.first.startsAt, other.first.startsAt) &&
      (last && otherLast
        ? isSameDay(last.startsAt, otherLast.startsAt)
        : last === otherLast) &&
      one.past === other.past
    )
  }
  return (
    isSameDay(a.date, b.date) &&
    isSameAnswer(a.deleted, b.deleted) &&
    ANSWERS.every((answer) => isSameAnswer(a.dates[answer], b.dates[answer]))
  )
}

/**
 * What to write for the answer of the student. Null when the dates or the tasks are no
 * longer those that the question told: nothing is written, and `askAbout` asks again.
 */
export function planAnswer(
  content: SeriesContent,
  request: SeriesRequest,
  {
    asked,
    answer,
    ids,
  }: { asked: AskedQuestion; answer: SeriesAnswer; ids: SeriesIds },
  student: StudentClock,
): { plan: SeriesPlan; date: ShownDate<SeriesEvent> } | null {
  const date = findShown(content, request, student)
  // A date that is over since is not a change.
  const now = askAbout(content, request, student, asked.at)
  if (!date || !now || !saysSameDates(asked, now, student)) return null
  const plan = planSeriesEdit({
    open: followDate(request.open, date),
    edit: request.edit,
    content,
    clock: student.clock,
    question: asked.question,
    answer,
    ids,
  })
  return plan && { plan, date }
}

/**
 * Makes an event of its own of a date that a series gives, for a task: the tasks of a
 * series show on its first date. Null when the date shows no more.
 */
export function planOwnDate(
  content: SeriesContent,
  seen: SeenDate,
  student: Pick<StudentClock, "clock">,
  ids: SeriesIds,
): SeriesPlan | null {
  const date = findShown(content, seen, student)
  if (!date) return null
  const edit = { do: "own" } as const
  const open = { event: date.event.id, day: date.day }
  const input = { open, edit, content, clock: student.clock }
  const question = questionOfSeriesEdit(input)
  return question?.ask === "nothing"
    ? planSeriesEdit({ ...input, question, answer: question.answer, ids })
    : null
}

/**
 * The date that an edit of this device leaves open, by the `event` of its plan that holds
 * it now. Read it from the content that the plan was just written to. Null when it shows
 * no more.
 */
export function shownAfter(
  content: SeriesContent,
  event: string,
  { open, edit }: SeriesRequest,
  clock: ZoneClock,
): SeenDate | null {
  const saved = edit.do === "change" ? edit.form.saved.startsAt : null
  const range = saved && {
    from: saved,
    to: new Date(saved.getTime() + 1),
  }
  const date =
    (range &&
      datesBetween(content, range, clock).find(
        (one) =>
          one.event.id === event &&
          one.startsAt.getTime() === range.from.getTime(),
      )) ??
    // Another device can change the hours while the form is open.
    findDate(content, { event, day: open.day }, clock)
  return date?.event.id === event ? seenOf(date) : null
}

/** Whether a screen is still on this date, wherever it went since. */
export const isSameSeen = (a: SeenDate, b: SeenDate): boolean =>
  a.open.day === b.open.day &&
  a.family === b.family &&
  (a.open.day !== null || a.open.event === b.open.event)
