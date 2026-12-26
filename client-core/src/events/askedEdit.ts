import { type AnswerDates, datesOfAnswer } from "./answerDates"
import { datesBetween, findDate } from "./dates"
import { DAY_MS } from "./days"
import {
  type DatedContent,
  type DatedEvent,
  familyOf,
  type ShownDate,
} from "./families"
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

/** What the student does, and on which date. */
export type SeriesRequest = {
  open: OpenDate
  /** When this date started on the screen. */
  shownAt: Date
  edit: SeriesEdit
}

/** A question and all that it says, from the same content. */
export type AskedQuestion = {
  question: SeriesQuestion
  /** When it was asked: what is over is counted at that moment. */
  at: Date
  /** The start of the open date. */
  date: Date
  /** What each answer is about. */
  dates: Partial<Record<SeriesAnswer, AnswerDates>>
}

const ANSWERS = ["this", "following", "all"] as const

const addMs = (date: Date, ms: number) => new Date(date.getTime() + ms)

const answersOf = (question: SeriesQuestion): readonly SeriesAnswer[] =>
  question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]

/**
 * The date of the screen, where it is now. A series that repeats no more keeps its id, and
 * its only event can be on another day: that is not the date that was open. In the same way
 * an event that started to repeat is the date of the day that was open, and no other one.
 */
export function findShown<E extends DatedEvent>(
  content: DatedContent<E>,
  { open, shownAt }: Pick<SeriesRequest, "open" | "shownAt">,
  { clock, isSameDay }: StudentClock,
): ShownDate<E> | null {
  const isOnThatDay = ({ startsAt }: ShownDate<E>) =>
    isSameDay(startsAt, shownAt)
  const date = findDate(content, open, clock)
  if (!date) return null
  if (open.day !== null)
    return date.day !== null || isOnThatDay(date) ? date : null
  const opened = content.events.find(({ id }) => id === open.event)
  if (date.day === null || !opened?.repeat) return date
  return findOnDay({ content, opened, isOnThatDay }, shownAt, clock)
}

/**
 * The date of a series on a day of the student, when only the day is known. It can be an
 * event of its own already. Another date that was moved to this day is not the one that the
 * rule gives there.
 */
function findOnDay<E extends DatedEvent>(
  {
    content,
    opened,
    isOnThatDay,
  }: {
    content: DatedContent<E>
    opened: E
    isOnThatDay: (date: ShownDate<E>) => boolean
  },
  shownAt: Date,
  clock: ZoneClock,
): ShownDate<E> | null {
  // A day of the student can have 25 hours.
  const range = {
    from: addMs(shownAt, -2 * DAY_MS),
    to: addMs(shownAt, 2 * DAY_MS),
  }
  const onThatDay = (among: DatedContent<E>) =>
    datesBetween(among, range, clock).filter(isOnThatDay)
  const given = onThatDay({ events: [opened], marks: [] })
  const names = new Set(given.map(({ day }) => day))
  const family = familyOf(opened)
  const dates = onThatDay(content).filter(
    ({ event, day }) =>
      day !== null &&
      familyOf(event) === family &&
      (names.size === 0 || names.has(day)),
  )
  return dates.find(({ event }) => event.id === opened.id) ?? dates[0] ?? null
}

/** The date can be in another series since, when its own was cut elsewhere. */
export const followDate = (
  open: OpenDate,
  { event, day }: ShownDate<SeriesEvent>,
): OpenDate =>
  open.day !== null && day !== null ? { event: event.id, day } : open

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
  return { question, at, date, dates }
}

/** Whether both name the same days. `planSeriesEdit` compares the questions themselves. */
export function saysSameDates(
  a: AskedQuestion,
  b: AskedQuestion,
  { isSameDay }: StudentClock,
): boolean {
  const isSameAnswer = (one?: AnswerDates, other?: AnswerDates) => {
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
  open: OpenDate,
  { clock, ids }: { clock: ZoneClock; ids: SeriesIds },
): SeriesPlan | null {
  const date = findDate(content, open, clock)
  if (!date) return null
  const edit = { do: "own" } as const
  const input = { open: followDate(open, date), edit, content, clock }
  const question = questionOfSeriesEdit(input)
  return question?.ask === "nothing"
    ? planSeriesEdit({ ...input, question, answer: question.answer, ids })
    : null
}

/** The date that an edit leaves open, by the `event` of its plan that holds it now. */
export function shownAfter(
  content: SeriesContent,
  event: string,
  { open, edit }: Pick<SeriesRequest, "open" | "edit">,
  clock: ZoneClock,
): OpenDate {
  if (edit.do !== "change") return { ...open, event }
  const { startsAt, endsAt } = edit.form.saved
  const range = { from: startsAt, to: new Date(endsAt.getTime() + 1) }
  const date = datesBetween(content, range, clock).find(
    (one) =>
      one.event.id === event && one.startsAt.getTime() === startsAt.getTime(),
  )
  return { event, day: date ? date.day : open.day }
}
