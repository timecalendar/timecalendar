import type {
  AnswerDates,
  AskedQuestion,
  SeriesAnswer,
  SeriesQuestion,
} from "@timecalendar/client-core/events"
import { seriesContentOf } from "../store/seriesEdits"
import { BASKET } from "./weeklySeries"

// Questions about a weekly practice, from Thursday 15 October 2026 on.

const [event] = seriesContentOf({
  personalEvents: [BASKET],
  dateMarks: [],
  tasks: [],
}).events
if (!event) throw new Error("No event")

const dateOn = (day: string): AnswerDates["first"] => ({
  event,
  day: null,
  startsAt: new Date(`${day}T18:30`),
  endsAt: new Date(`${day}T20:00`),
})

/** From a day to another one, or on for ever. */
export const datesFrom = (
  first: string,
  last: string | null = first,
  past = 0,
): AnswerDates => ({
  first: dateOn(first),
  last: last === null ? null : dateOn(last),
  past,
})

const ASKED_ON = {
  at: new Date("2026-10-21T10:00"),
  date: new Date("2026-10-29T18:30"),
  tasks: [],
}

type Scope = { dates: number | null; tasks?: number; about: AnswerDates }

/** The usual question, with its answers in the order of the screen. */
export function askWhich(
  scopes: Partial<Record<SeriesAnswer, Scope>>,
): AskedQuestion {
  const asked = (["this", "following", "all"] as const).flatMap((answer) => {
    const scope = scopes[answer]
    return scope ? [{ answer, ...scope }] : []
  })
  return {
    ...ASKED_ON,
    question: {
      ask: "choose",
      hasDatesThatStay: false,
      answers: asked.map(({ answer, dates, tasks = 0 }) => ({
        answer,
        dates,
        tasks,
      })),
    },
    dates: Object.fromEntries(
      asked.map(({ answer, about }) => [answer, about]),
    ),
    deleted: null,
  }
}

/** A question with one button. */
export const askToConfirm = (
  sentence: Extract<SeriesQuestion, { ask: "confirm" }>["sentence"],
  hasDatesThatStay = false,
  /** What "Jamais" deletes, or null when every date that follows stays. */
  deleted: Omit<Scope, "tasks"> | null = null,
): AskedQuestion => {
  const asked = {
    ask: "confirm",
    hasDatesThatStay,
    answer: sentence === "changeAll" ? "all" : "following",
    dates: null,
    tasks: 0,
  } as const
  if (sentence !== "deleteFollowing")
    return {
      ...ASKED_ON,
      question: { ...asked, sentence },
      dates: {},
      deleted: null,
    }
  return {
    ...ASKED_ON,
    question: { ...asked, sentence, deleted: deleted ? deleted.dates : 0 },
    dates: {},
    deleted: deleted?.about ?? null,
  }
}
