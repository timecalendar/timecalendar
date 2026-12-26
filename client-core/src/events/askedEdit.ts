import { type AnswerDates, datesDeleted, datesOfAnswer } from "./answerDates"
import { datesBetween } from "./dates"
import { familyOf, type ShownDate } from "./families"
import {
  findAgain,
  findShown,
  isOnDay,
  openOf,
  type SeenDate,
  seenOf,
  type StudentClock,
} from "./seenDate"
import type {
  SeriesAnswer,
  SeriesContent,
  SeriesEdit,
  SeriesEvent,
  SeriesIds,
  SeriesPlan,
} from "./seriesEdit"
import { planSeriesEdit } from "./seriesPlan"
import { questionOfSeriesEdit, type SeriesQuestion } from "./seriesQuestion"
import { isSame } from "./seriesWrites"
import type { ZoneClock } from "./zones"

// From the date on screen to an edit that can be written. The content can change at any
// moment: before the question, and while it is open.

/** What the student does, and on which date. */
export type SeriesRequest = SeenDate & { edit: SeriesEdit }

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
  /** The tasks that a deletion can take, each after the id of its event. */
  tasks: readonly string[]
}

const ANSWERS = ["this", "following", "all"] as const

const answersOf = (question: SeriesQuestion): readonly SeriesAnswer[] =>
  question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]

const tasksOf = ({ events, tasks }: SeriesContent, open: SeriesEvent) => {
  const family = familyOf(open)
  const ids = new Set(
    events.filter((one) => familyOf(one) === family).map(({ id }) => id),
  )
  return tasks
    .flatMap(({ id, owner }) =>
      "personalEvent" in owner && ids.has(owner.personalEvent)
        ? [`${owner.personalEvent} ${id}`]
        : [],
    )
    .sort()
}

/** Null when the edit cannot be written: often, the date shows no more. */
export function askAbout(
  content: SeriesContent,
  request: SeriesRequest,
  student: StudentClock,
  at: Date,
): AskedQuestion | null {
  const { clock } = student
  const shown = findShown(content, request, student)
  if (!shown) return null
  const input = { open: openOf(shown), edit: request.edit, content, clock }
  const question = questionOfSeriesEdit(input)
  if (!question) return null
  const date = shown.startsAt
  // Deleted without a word, it must be on the day that the student saw.
  const isUnseen = request.edit.do === "delete" && question.ask === "nothing"
  if (isUnseen && !isOnDay(shown, request, student)) return null
  const dates: AskedQuestion["dates"] = {}
  for (const answer of answersOf(question)) {
    const about = datesOfAnswer({ ...input, now: at }, answer)
    if (about) dates[answer] = about
  }
  const isStop =
    question.ask === "confirm" && question.sentence === "deleteFollowing"
  const deleted = isStop ? datesDeleted({ ...input, now: at }) : null
  // "Jamais" takes none: the changed dates stay, and the tasks of the series move.
  const tasks =
    request.edit.do === "delete" ? tasksOf(content, shown.event) : []
  return { question, at, date, dates, deleted, tasks }
}

/**
 * Whether both name the same days and tasks. `planSeriesEdit` compares the questions
 * themselves, which only count the tasks: another one can be in the place of one.
 */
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
    isSame(a.tasks, b.tasks) &&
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
    open: openOf(date),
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
 * series show on its first date. Null when the date is no longer on the day on screen:
 * nothing is asked before a task is added.
 */
export function planOwnDate(
  content: SeriesContent,
  seen: SeenDate,
  student: StudentClock,
  ids: SeriesIds,
): SeriesPlan | null {
  const date = findShown(content, seen, student)
  if (!date || !isOnDay(date, seen, student)) return null
  const edit = { do: "own" } as const
  const input = { open: openOf(date), edit, content, clock: student.clock }
  const question = questionOfSeriesEdit(input)
  return question?.ask === "nothing"
    ? planSeriesEdit({ ...input, question, answer: question.answer, ids })
    : null
}

/** The date of this event that starts at this very moment. */
const findAt = (
  content: SeriesContent,
  event: string,
  from: Date,
  clock: ZoneClock,
) =>
  datesBetween(content, { from, to: new Date(from.getTime() + 1) }, clock).find(
    (one) =>
      one.event.id === event && one.startsAt.getTime() === from.getTime(),
  )

/**
 * The date that an edit of this device leaves open, by its plan. Read it from the content
 * that the plan was just written to. Null when it shows no more.
 */
export function shownAfter(
  content: SeriesContent,
  { event, startsAt }: Pick<SeriesPlan, "event" | "startsAt">,
  clock: ZoneClock,
): SeenDate | null {
  const date = event && startsAt && findAt(content, event, startsAt, clock)
  return date ? seenOf(date) : null
}

/**
 * Where the undo of an edit of this device puts the date again: `before`, or the `event`
 * that the plan of the edit named. A date that got an event of its own keeps it after the
 * undo, with what the series gives. Null when neither shows at that very moment.
 */
export function shownAfterUndo(
  content: SeriesContent,
  before: SeenDate,
  event: string,
  student: StudentClock,
): SeenDate | null {
  const again = findAgain(content, before, student)
  if (again) return seenOf(again)
  const held = findAt(content, event, before.shownAt, student.clock)
  return held ? seenOf(held) : null
}
