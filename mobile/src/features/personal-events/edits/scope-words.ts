import {
  type AnswerDates,
  type AskedQuestion,
  isRemoval,
  scopeOf,
  scopesOf,
  type SeriesAnswer,
  type SeriesDeed,
} from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"

import type { NativeListRadioDialogHint } from "@/components/chrome"
import {
  type AppLocale,
  capitalized,
  dateInText,
  dayKey,
  formatPartOfDay,
} from "@/features/calendar/data"

// The words of the question about a series, as on the website. `client-core` says which
// question it is, and what each answer is about.

/** How the student reads a date. */
export interface Reader {
  t: TFunction
  locale: AppLocale
  zone: string
}

/** A question as it is on screen. */
export interface ShownQuestion {
  asked: AskedQuestion
  deed: SeriesDeed
  title: string
  /** It is not the one of before: something else changed the events. */
  hasChanged: boolean
}

function dayParts(
  day: string,
  { locale }: Reader,
  hasShortMonth = locale === "en",
) {
  const [year = "", , date] = day.split("-")
  return {
    weekday: capitalized(formatPartOfDay(day, "EEE", locale), locale),
    date: dateInText(Number(date), locale),
    month: formatPartOfDay(day, hasShortMonth ? "MMM" : "MMMM", locale),
    year,
  }
}

/** "Jeu. 15 octobre 2026". */
const dayText = (date: Date, reader: Reader) =>
  reader.t(
    "personalEvents.scope.day",
    dayParts(dayKey(date, reader.zone), reader),
  )

/** "Jeu. 15 octobre 2026", "Du 15 oct. au 17 déc. 2026" or "À partir du 15 octobre 2026". */
export function datesText(
  { first: { startsAt }, last }: AnswerDates,
  reader: Reader,
): string {
  const { t, locale, zone } = reader
  const first = dayKey(startsAt, zone)
  if (!last)
    return t("personalEvents.scope.from", {
      first: t(
        "personalEvents.scope.dayOfAnyYear",
        dayParts(first, reader, false),
      ),
    })
  const end = dayKey(last.startsAt, zone)
  if (first === end) return dayText(startsAt, reader)
  const isInOneYear = first.slice(0, 4) === end.slice(0, 4)
  return capitalized(
    t("personalEvents.scope.fromTo", {
      first: t(
        `personalEvents.scope.${isInOneYear ? "dayOfYear" : "dayOfAnyYear"}`,
        dayParts(first, reader, true),
      ),
      last: t("personalEvents.scope.dayOfAnyYear", dayParts(end, reader, true)),
    }),
    locale,
  )
}

/** The days, then how many events when there are several. */
function linesOf(
  about: AnswerDates | null,
  count: number | null,
  reader: Reader,
): NativeListRadioDialogHint[] {
  if (!about) return []
  const lines = [{ text: datesText(about, reader) }]
  if (count === null || count === 1) return lines
  const { t } = reader
  const events = t("personalEvents.scope.events", { count })
  return [
    ...lines,
    about.past > 0
      ? {
          text: `${events}, `,
          strong: t("personalEvents.scope.past", { count: about.past }),
        }
      : { text: events },
  ]
}

/** The small lines under an answer. */
export const hintOf = (
  { question, dates }: AskedQuestion,
  answer: SeriesAnswer,
  reader: Reader,
) =>
  linesOf(
    dates[answer] ?? null,
    scopeOf(question, answer)?.dates ?? null,
    reader,
  )

/** What "Jamais" deletes. Nothing when every date that follows stays. */
function deletedText(
  { question, deleted }: AskedQuestion,
  reader: Reader,
): string[] {
  if (question.ask !== "confirm" || question.sentence !== "deleteFollowing")
    return []
  const lines = linesOf(deleted, question.deleted, reader)
  const text = lines.map((line) => line.text + (line.strong ?? "")).join("\n")
  return text ? [text] : []
}

export const questionTitle = (
  { asked: { question }, deed, title }: ShownQuestion,
  { t }: Reader,
) =>
  question.ask === "confirm"
    ? t(`personalEvents.scope.${question.sentence}`)
    : t(`personalEvents.scope.${deed}`, { title })

/** The button that acts: it says how many events go. */
export function confirmLabel(
  { asked: { question }, deed }: ShownQuestion,
  answer: SeriesAnswer,
  { t }: Reader,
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

const keptText = ({ question }: AskedQuestion, { t }: Reader) =>
  question.ask !== "nothing" && question.hasDatesThatStay
    ? [t("personalEvents.scope.kept")]
    : []

/** What comes with an answer: the dates that "Jamais" deletes or that stay, and the tasks. */
export function notesOf(
  asked: AskedQuestion,
  answer: SeriesAnswer,
  reader: Reader,
): string[] {
  const count = scopeOf(asked.question, answer)?.tasks ?? 0
  return [
    ...deletedText(asked, reader),
    ...keptText(asked, reader),
    ...(count > 0 ? [reader.t("personalEvents.scope.tasks", { count })] : []),
  ]
}

/** "Tous les événements (14)", for a question whose answers have no small text. */
export function answerWithDates(
  { question }: AskedQuestion,
  answer: SeriesAnswer,
  { t }: Reader,
): string {
  const label = t(`personalEvents.scope.${answer}`)
  const count = scopeOf(question, answer)?.dates ?? null
  return answer === "this" || count === null
    ? label
    : t("personalEvents.scope.answerWithDates", { answer: label, dates: count })
}

/** All that is under the title of a question with one button. */
export const confirmMessage = (
  { asked, hasChanged }: ShownQuestion,
  answer: SeriesAnswer,
  reader: Reader,
): string =>
  [
    ...(hasChanged ? [reader.t("personalEvents.scope.changedMeanwhile")] : []),
    ...notesOf(asked, answer, reader),
  ].join("\n")

/** All that is under the title of a question where nothing is picked in advance. */
export function questionMessage(
  { asked, hasChanged }: ShownQuestion,
  reader: Reader,
): string {
  const { t } = reader
  const { question, date, dates } = asked
  const past = dates.all?.past ?? 0
  const total = scopeOf(question, "all")?.dates ?? null
  const hasTasks = scopesOf(question).some(({ tasks }) => tasks > 0)
  return [
    ...(hasChanged ? [t("personalEvents.scope.changedMeanwhile")] : []),
    dayText(date, reader),
    ...(past > 0 && total !== null
      ? [t("personalEvents.scope.pastOfAll", { count: past, total })]
      : []),
    ...keptText(asked, reader),
    ...(hasTasks ? [t("personalEvents.scope.tasksOfDates")] : []),
  ].join("\n")
}
