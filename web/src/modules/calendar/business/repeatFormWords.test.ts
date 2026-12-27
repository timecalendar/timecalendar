import {
  intlClock,
  readRepeat,
  type RepeatPreset,
} from "@timecalendar/client-core/events"
import examples from "@timecalendar/client-core/examples/repeats.json"
import { describe, expect, it } from "vitest"
import { i18n } from "@/lib/i18n"
import {
  dateOfYear,
  lineText,
  meaningOf,
  listedDates,
  shortDate,
  wholeDate,
} from "./repeatFormWords"
import "../components/PersonalEvents/Repeat/screens"

const line = (language: "fr" | "en", parts: object) => {
  const rule = readRepeat({ ...examples.rule, ...parts }, intlClock)
  if (!rule) throw new Error("Not a rule")
  return lineText(
    i18n.getFixedT(language, "repeat"),
    i18n.getFixedT(language, "calendar"),
    language,
    rule,
  )
}

describe("the line of the form", () => {
  it.each<[parts: object, fr: string, en: string]>([
    [{ unit: "day", every: 3 }, "Tous les 3 jours", "Every 3 days"],
    [{}, "Tous les jeudis", "Every Thursday"],
    [
      { weekdays: [1, 4] },
      "Toutes les semaines, lun. et jeu.",
      "Every week, Mon and Thu",
    ],
    [
      { every: 2 },
      "Toutes les 2 semaines, le jeudi",
      "Every 2 weeks on Thursday",
    ],
    [
      { every: 2, weekdays: [1, 4] },
      "Toutes les 2 semaines, lun. et jeu.",
      "Every 2 weeks, Mon and Thu",
    ],
    [
      { every: 2, weekdays: [1, 2, 3, 4, 5] },
      "Toutes les 2 semaines, du lundi au vendredi",
      "Every 2 weeks, Monday to Friday",
    ],
    [
      { unit: "month", from: "2026-10-01" },
      "Tous les mois, le 1er",
      "Every month on the 1st",
    ],
    [
      { unit: "year" },
      "Tous les ans, le 15 octobre",
      "Every year on October 15",
    ],
  ])("says %j", (parts, fr, en) => {
    expect([line("fr", parts), line("en", parts)]).toEqual([fr, en])
  })
})

describe("what a choice of the menu means", () => {
  it.each<[RepeatPreset, day: string, fr: string | null, en: string | null]>([
    ["day", "2026-10-15", null, null],
    ["workdays", "2026-10-15", null, null],
    ["week", "2026-10-15", "jeudi", "Thursday"],
    ["twoWeeks", "2026-10-18", "dimanche", "Sunday"],
    ["month", "2026-10-15", "le 15", "on the 15th"],
    ["month", "2026-10-01", "le 1er", "on the 1st"],
    ["year", "2026-10-15", "15 octobre", "October 15"],
    ["year", "2028-02-29", "29 février", "February 29"],
  ])("%s from %s on", (preset, day, fr, en) => {
    const say = (language: "fr" | "en") =>
      meaningOf(i18n.getFixedT(language, "repeat"), language, preset, day)
    expect([say("fr"), say("en")]).toEqual([fr, en])
  })
})

/** No line ends inside it. */
const inOnePiece = (date: string) => date.replaceAll(" ", "\u00a0")

describe("the dates of the form", () => {
  it.each<[Date, fr: string[], en: string[]]>([
    [
      new Date(2026, 9, 15, 18, 30),
      ["jeu. 15 octobre 2026", inOnePiece("15 oct. 2026"), "jeu. 15 oct."],
      ["Thu, Oct 15, 2026", inOnePiece("Oct 15, 2026"), "Thu Oct 15"],
    ],
    [
      new Date(2026, 9, 1),
      ["jeu. 1er octobre 2026", inOnePiece("1er oct. 2026"), "jeu. 1er oct."],
      ["Thu, Oct 1, 2026", inOnePiece("Oct 1, 2026"), "Thu Oct 1"],
    ],
  ])("writes %s", (date, fr, en) => {
    const write = (language: string) =>
      [wholeDate, dateOfYear, shortDate].map((words) => words(date, language))
    expect([write("fr"), write("en")]).toEqual([fr, en])
  })

  it.each<[string, Date[], fr: string[], en: string[]]>([
    [
      "in one year",
      [new Date(2026, 9, 1), new Date(2026, 9, 26)],
      ["jeu. 1er oct.", "lun. 26 oct."],
      ["Thu Oct 1", "Mon Oct 26"],
    ],
    [
      "in two years",
      [new Date(2026, 11, 31, 23, 59), new Date(2027, 0, 1)],
      ["jeu. 31 déc. 2026", "ven. 1er janv. 2027"],
      ["Thu Dec 31 2026", "Fri Jan 1 2027"],
    ],
    ["of nothing", [], [], []],
  ])("lists dates %s", (_, dates, fr, en) => {
    expect(listedDates(dates, "fr")).toBe(fr.map(inOnePiece).join(", "))
    expect(listedDates(dates, "en")).toBe(en.map(inOnePiece).join(", "))
  })
})
