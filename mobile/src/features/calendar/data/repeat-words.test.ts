import { intlClock, readRepeat } from "@timecalendar/client-core/events"
import examples from "@timecalendar/client-core/examples/repeats.json"

import i18n from "@/i18n"

import { repeatText } from "./repeat-words"

const words = (language: "fr" | "en", parts: object, hasShortDays = false) => {
  const rule = readRepeat({ ...examples.rule, ...parts }, intlClock)
  if (!rule) throw new Error("Not a rule")
  return repeatText(i18n.getFixedT(language), language, rule, { hasShortDays })
}

describe("the rule of an event in words", () => {
  // The same sentences as `repeatWords.test.ts` of the website.
  it.each<[parts: object, fr: string, en: string]>([
    [{ unit: "day" }, "Tous les jours", "Every day"],
    [{ unit: "day", every: 3 }, "Tous les 3 jours", "Every 3 days"],
    [{}, "Tous les jeudis", "Every Thursday"],
    [
      { every: 2 },
      "Toutes les 2 semaines, le jeudi",
      "Every 2 weeks on Thursday",
    ],
    [
      { weekdays: [1, 4] },
      "Toutes les semaines, le lundi et le jeudi",
      "Every week on Monday and Thursday",
    ],
    [
      { every: 2, weekdays: [1, 3, 4] },
      "Toutes les 2 semaines, le lundi, le mercredi et le jeudi",
      "Every 2 weeks on Monday, Wednesday, and Thursday",
    ],
    [{ weekdays: [1, 2, 3, 4, 5] }, "Du lundi au vendredi", "Monday to Friday"],
    [
      { every: 2, weekdays: [1, 2, 3, 4, 5] },
      "Toutes les 2 semaines, du lundi au vendredi",
      "Every 2 weeks, Monday to Friday",
    ],
    [{ unit: "month" }, "Tous les mois, le 15", "Every month on the 15th"],
    [
      { unit: "month", from: "2026-10-01", every: 2 },
      "Tous les 2 mois, le 1er",
      "Every 2 months on the 1st",
    ],
    [
      { unit: "year" },
      "Tous les ans, le 15 octobre",
      "Every year on October 15",
    ],
    [
      { unit: "year", from: "2026-08-01", every: 4 },
      "Tous les 4 ans, le 1er août",
      "Every 4 years on August 1",
    ],
  ])("%j", (parts, fr, en) => {
    expect(words("fr", { until: null, ...parts })).toBe(fr)
    expect(words("en", { until: null, ...parts })).toBe(en)
  })

  it("has a text for every kind of summary", () => {
    for (const { parts } of examples.summaries)
      for (const language of ["fr", "en"] as const)
        for (const hasShortDays of [false, true])
          expect(words(language, parts, hasShortDays)).not.toMatch(
            /[{}]|personalEvents/,
          )
  })

  it.each<[until: string, fr: string, en: string]>([
    ["2026-12-17", "17 déc. 2026", "Dec 17, 2026"],
    ["2027-01-01", "1er janv. 2027", "Jan 1, 2027"],
  ])("says that it ends on %s", (until, fr, en) => {
    expect(words("fr", { until })).toBe(`Tous les jeudis, jusqu’au ${fr}`)
    expect(words("en", { until })).toBe(`Every Thursday until ${en}`)
  })

  it("has short days in a list, and a single day in full", () => {
    const parts = { every: 2, weekdays: [1, 4], until: null }
    expect(words("fr", parts, true)).toBe("Toutes les 2 semaines, lun. et jeu.")
    expect(words("en", parts, true)).toBe("Every 2 weeks, Mon and Thu")
    expect(words("fr", { until: null }, true)).toBe("Tous les jeudis")
  })

  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [11, "11th"],
    [13, "13th"],
    [21, "21st"],
    [22, "22nd"],
    [31, "31st"],
  ])("says the rank of the day %i of a month in English", (day, rank) => {
    const from = `2026-10-${String(day).padStart(2, "0")}`
    expect(words("en", { unit: "month", from, until: null })).toBe(
      `Every month on the ${rank}`,
    )
  })

  it("says when this version does not know the rule", () => {
    expect(repeatText(i18n.getFixedT("fr"), "fr", null)).toBe(
      "Répétition non prise en charge par cette version",
    )
  })
})
