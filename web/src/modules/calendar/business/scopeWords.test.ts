import type { TFunction } from "i18next"
import { describe, expect, it } from "vitest"
import { i18n } from "@/lib/i18n"
import { askToConfirm, askWhich, datesFrom } from "../testing/seriesQuestions"
import {
  confirmLabel,
  datesText,
  doneMessage,
  questionTitle,
} from "./scopeWords"

const LANGUAGES = ["fr", "en"] as const
const inBoth = (say: (t: TFunction<"calendar">, language: string) => string) =>
  LANGUAGES.map((name) => say(i18n.getFixedT(name, "calendar"), name))

describe("the dates of an answer in words", () => {
  it.each([
    [datesFrom("2026-10-15"), "Jeu. 15 octobre 2026", "Thu, October 15, 2026"],
    [
      datesFrom("2026-11-01"),
      "Dim. 1er novembre 2026",
      "Sun, November 1, 2026",
    ],
    [
      datesFrom("2026-10-15", "2026-12-17"),
      "Du 15 oct. au 17 déc. 2026",
      "Oct 15 to Dec 17, 2026",
    ],
    // Each has its year when it is not the same.
    [
      datesFrom("2026-10-15", "2027-01-07"),
      "Du 15 oct. 2026 au 7 janv. 2027",
      "Oct 15, 2026 to Jan 7, 2027",
    ],
    [
      datesFrom("2026-10-01", null),
      "À partir du 1er octobre 2026",
      "From October 1, 2026",
    ],
  ])("%#: %o", (dates, ...words) => {
    expect(inBoth((t, language) => datesText(t, language, dates))).toEqual(
      words,
    )
  })
})

const { question } = askWhich({
  this: { dates: 1, about: datesFrom("2026-10-29") },
  following: { dates: null, about: datesFrom("2026-10-29", null) },
  all: { dates: 1234, about: datesFrom("2026-10-15", "2050-12-17") },
})

describe("the button of the question", () => {
  it.each([
    ["remove", "this", "Supprimer", "Delete"],
    // Nobody can count dates without an end.
    ["remove", "following", "Supprimer", "Delete"],
    ["remove", "all", "Supprimer 1234 événements", "Delete 1234 events"],
    ["change", "all", "Enregistrer", "Save"],
  ] as const)("to %s %s", (deed, answer, ...words) => {
    expect(inBoth((t) => confirmLabel(t, question, deed, answer))).toEqual(
      words,
    )
  })
})

describe("a question with one button", () => {
  it.each([
    ["changeAll", "Modifier tous les événements ?", "Modifier"],
    ["changeFollowing", "Modifier cet événement et les suivants ?", "Modifier"],
    ["deleteFollowing", "Supprimer les dates suivantes ?", "Supprimer"],
  ] as const)("%s", (sentence, title, button) => {
    const t = i18n.getFixedT("fr", "calendar")
    const asked = askToConfirm(sentence).question
    expect(questionTitle(t, asked, "change", "Basket")).toBe(title)
    expect(confirmLabel(t, asked, "change", "all")).toBe(button)
  })
})

it("says one event or several once it is done", () => {
  const t = i18n.getFixedT("fr", "calendar")
  const messages = (["remove", "change"] as const).flatMap((deed) =>
    [1, 7, null].map((dates) => doneMessage(t, deed, { dates })),
  )
  expect(messages).toEqual([
    "Événement supprimé",
    "Événements supprimés",
    "Événements supprimés",
    "Événement modifié",
    "Événements modifiés",
    "Événements modifiés",
  ])
})
