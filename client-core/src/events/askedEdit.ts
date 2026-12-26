import { type AnswerDates, datesDeleted, datesOfAnswer } from "./answerDates"
import { datesBetween, findDate, findSame } from "./dates"
import type { DatedContent, DatedEvent, ShownDate } from "./families"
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

/** Where open details saw their date last, and the event that they were opened on. */
export type LastSeen = Pick<SeriesRequest, "open" | "shownAt"> & {
  openedAs: string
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
  /** What "Jamais" deletes, without the open date nor those that stay. */
  deleted: AnswerDates | null
}

const ANSWERS = ["this", "following", "all"] as const

const answersOf = (question: SeriesQuestion): readonly SeriesAnswer[] =>
  question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]

/**
 * The date of the screen, where it is now: every screen and every write asks it here. A
 * series that repeats no more keeps its id, and nothing says which of its dates is left:
 * it is the one that was open only when it starts at the same moment.
 */
export function findShown<E extends DatedEvent>(
  content: DatedContent<E>,
  { open, shownAt }: Pick<SeriesRequest, "open" | "shownAt">,
  { clock }: Pick<StudentClock, "clock">,
): ShownDate<E> | null {
  const date = findSame(content, { ...open, startedAt: shownAt }, clock)
  if (!date) return null
  const isSameDate =
    open.day === null ||
    date.day !== null ||
    date.startsAt.getTime() === shownAt.getTime()
  return isSameDate ? date : null
}

/**
 * The same for details that stay open, and follow the date at each change. It is where it
 * was last, or in the event that was opened: an undo can remove its own event since.
 */
export function findFollowed<E extends DatedEvent>(
  content: DatedContent<E>,
  { openedAs, ...last }: LastSeen,
  student: Pick<StudentClock, "clock">,
): ShownDate<E> | null {
  const { event, day } = last.open
  const shown = findShown(content, last, student)
  if (shown || day === null || event === openedAs) return shown
  const first = { ...last, open: { event: openedAs, day } }
  return findShown(content, first, student)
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
  shown: Pick<SeriesRequest, "open" | "shownAt">,
  student: Pick<StudentClock, "clock">,
  ids: SeriesIds,
): SeriesPlan | null {
  const date = findShown(content, shown, student)
  if (!date) return null
  const edit = { do: "own" } as const
  const open = { event: date.event.id, day: date.day }
  const input = { open, edit, content, clock: student.clock }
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
  const saved = datesBetween(content, range, clock).find(
    (one) =>
      one.event.id === event && one.startsAt.getTime() === startsAt.getTime(),
  )
  // Another device can change the hours while the form is open.
  const date = saved ?? findDate(content, { event, day: open.day }, clock)
  return { event, day: date ? date.day : open.day }
}
