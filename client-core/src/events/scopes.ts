import type { SeriesAnswer } from "./seriesEdit"
import type { SeriesQuestion, SeriesScope } from "./seriesQuestion"

// How an app reads a question: its answers, and whether it deletes.

/** What the student asked for. */
export type SeriesDeed = "change" | "remove"

/** The answers of a question, in the order of the screen. */
export const scopesOf = (question: SeriesQuestion): readonly SeriesScope[] =>
  question.ask === "choose" ? question.answers : [question]

export const scopeOf = (question: SeriesQuestion, answer: SeriesAnswer) =>
  scopesOf(question).find((scope) => scope.answer === answer)

/** The answer stays picked when a question asked again still offers it. */
export const pickIn = (
  question: SeriesQuestion,
  picked?: SeriesAnswer,
): SeriesAnswer =>
  picked && scopeOf(question, picked)
    ? picked
    : (scopesOf(question)[0]?.answer ?? "this")

/** "Jamais" is a change of the rule, and it deletes the dates that follow. */
export const isRemoval = (question: SeriesQuestion, deed: SeriesDeed) =>
  deed === "remove" ||
  (question.ask === "confirm" && question.sentence === "deleteFollowing")
