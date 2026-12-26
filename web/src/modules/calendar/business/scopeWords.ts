import type {
  AnswerDates,
  SeriesAnswer,
  SeriesQuestion,
  SeriesScope,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"
import { localeOf } from "./repeatWords"

// The words of the question about a series. `client-core` says which question it is, and
// what each answer is about.

type Translate = TFunction<"calendar">

/** What the student asked for. */
export type SeriesDeed = "change" | "remove"

export const scopesOf = (question: SeriesQuestion): readonly SeriesScope[] =>
  question.ask === "choose" ? question.answers : [question]

export const scopeOf = (question: SeriesQuestion, answer: SeriesAnswer) =>
  scopesOf(question).find((scope) => scope.answer === answer)

/** "Jamais" is a change of the rule, and it deletes the dates that follow. */
export const isRemoval = (question: SeriesQuestion, deed: SeriesDeed) =>
  deed === "remove" ||
  (question.ask === "confirm" && question.sentence === "deleteFollowing")

export const questionTitle = (
  t: Translate,
  question: SeriesQuestion,
  deed: SeriesDeed,
  title: string,
) =>
  question.ask === "confirm"
    ? t(`personalEvents.scope.${question.sentence}`)
    : t(`personalEvents.scope.${deed}`, { title })

export function confirmLabel(
  t: Translate,
  question: SeriesQuestion,
  deed: SeriesDeed,
  answer: SeriesAnswer,
) {
  const removes = isRemoval(question, deed)
  if (question.ask === "confirm")
    return t(
      `personalEvents.scope.${removes ? "confirmRemove" : "confirmChange"}`,
    )
  if (!removes) return t("personalEvents.scope.save")
  const count = scopeOf(question, answer)?.dates ?? 1
  return count > 1
    ? t("personalEvents.scope.confirmRemoveSeveral", { count })
    : t("personalEvents.scope.confirmRemove")
}

/** What the message says once it is done. */
export const doneMessage = (
  t: Translate,
  deed: SeriesDeed,
  { dates }: Pick<SeriesScope, "dates">,
) => {
  const several = dates === 1 ? "" : "Several"
  return deed === "remove"
    ? t(`personalEvents.removed${several}`)
    : t(`personalEvents.changed${several}`)
}

/** The parts of a day on the clock of the browser, as the timetable shows it. */
function dayParts(day: Date, language: string, month: "short" | "long") {
  const nameOf = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(localeOf(language), options).format(day)
  const weekday = nameOf({ weekday: "short" })
  return {
    weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    date: day.getDate(),
    month: nameOf({ month }),
    // As a text: a number would get a space or a comma.
    year: String(day.getFullYear()),
  }
}

/** "Jeu. 15 octobre 2026", "Du 15 oct. au 17 déc. 2026" or "À partir du 15 octobre 2026". */
export function datesText(
  t: Translate,
  language: string,
  { first: { startsAt: first }, last }: AnswerDates,
): string {
  if (!last) {
    const day = dayParts(first, language, "long")
    return t("personalEvents.scope.from", {
      first: t("personalEvents.scope.dayOfAnyYear", day),
    })
  }
  const end = last.startsAt
  if (first.getTime() === end.getTime())
    return t("personalEvents.scope.day", dayParts(first, language, "long"))
  const isInOneYear = first.getFullYear() === end.getFullYear()
  return t("personalEvents.scope.fromTo", {
    first: t(
      `personalEvents.scope.${isInOneYear ? "dayOfYear" : "dayOfAnyYear"}`,
      dayParts(first, language, "short"),
    ),
    last: t(
      "personalEvents.scope.dayOfAnyYear",
      dayParts(end, language, "short"),
    ),
  })
}
