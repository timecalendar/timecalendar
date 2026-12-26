import {
  intlClock,
  readRepeatForm,
  type RepeatChoice,
  type RepeatForm,
} from "@timecalendar/client-core/events"
import { fromZonedTime } from "date-fns-tz"

import i18n from "@/i18n"

import { repeatLineText, repeatNotes, repeatOptions } from "./repeat-form-words"

// The sentences of R1 in `docs/projects/repeating-events/screens.md`.

const ZONE = "Europe/Paris"
const LANGUAGES = ["fr", "en"] as const
type Language = (typeof LANGUAGES)[number]

const reader = (locale: Language) => ({
  t: i18n.getFixedT(locale),
  locale,
  zone: ZONE,
})

const every = (
  count: number,
  unit: RepeatChoice["unit"],
  weekdays: RepeatChoice["weekdays"] = null,
): RepeatChoice => ({ every: count, unit, weekdays })

/** The form of a new event on this day. */
function formOn(day: string, choice: RepeatChoice | null = null) {
  const opened = {
    title: "",
    color: "#E91E63",
    startsAt: fromZonedTime(`${day}T18:30`, ZONE),
    endsAt: fromZonedTime(`${day}T20:00`, ZONE),
    location: "",
    description: "",
  }
  return readRepeatForm({
    content: { events: [], marks: [], tasks: [] },
    open: null,
    form: { opened, saved: opened },
    repeat: { choice },
    zone: ZONE,
    clock: intlClock,
  })
}

const THURSDAY = "2026-10-15"
const optionsOn = (day: string, locale: Language) =>
  repeatOptions(formOn(day), reader(locale)).options.map(
    ({ label, meaning }) => [label, meaning],
  )

describe("the choices of the line", () => {
  it("are these on a Thursday, each with what it means", () => {
    expect(optionsOn(THURSDAY, "fr")).toEqual([
      ["Jamais", undefined],
      ["Tous les jours", undefined],
      ["Du lundi au vendredi", undefined],
      ["Toutes les semaines", "jeudi"],
      ["Toutes les 2 semaines", "jeudi"],
      ["Tous les mois", "le 15"],
      ["Tous les ans", "15 octobre"],
    ])
    expect(optionsOn(THURSDAY, "en")).toEqual([
      ["Never", undefined],
      ["Every day", undefined],
      ["Monday to Friday", undefined],
      ["Every week", "Thursday"],
      ["Every 2 weeks", "Thursday"],
      ["Every month", "on the 15th"],
      ["Every year", "October 15"],
    ])
  })

  it("name the first of a month", () => {
    const meanings = (locale: Language) =>
      optionsOn("2026-10-01", locale)
        .slice(-2)
        .map(([, meaning]) => meaning)
    expect(meanings("fr")).toEqual(["le 1er", "1er octobre"])
    expect(meanings("en")).toEqual(["on the 1st", "October 1"])
  })

  it("leave out the days of work on a Saturday", () => {
    const values = repeatOptions(formOn("2026-10-17"), reader("en")).options
    expect(values.map(({ value }) => value)).toEqual([
      "never",
      "day",
      "week",
      "twoWeeks",
      "month",
      "year",
    ])
  })
})

describe("what is picked", () => {
  it.each<[string, RepeatChoice | null, string, string, string]>([
    ["never", null, "never", "Jamais", "Never"],
    ["day", every(1, "day"), "day", "Tous les jours", "Every day"],
    ["3 days", every(3, "day"), "custom", "Tous les 3 jours", "Every 3 days"],
    ["week", every(1, "week"), "week", "Tous les jeudis", "Every Thursday"],
    [
      "2 weeks",
      every(2, "week"),
      "twoWeeks",
      "Toutes les 2 semaines, le jeudi",
      "Every 2 weeks on Thursday",
    ],
    [
      "days of work",
      every(1, "week", [1, 2, 3, 4, 5]),
      "workdays",
      "Du lundi au vendredi",
      "Monday to Friday",
    ],
    [
      "2 days",
      every(1, "week", [1, 4]),
      "custom",
      "Toutes les semaines, lun. et jeu.",
      "Every week, Mon and Thu",
    ],
    [
      "2 days every 2 weeks",
      every(2, "week", [1, 4]),
      "custom",
      "Toutes les 2 semaines, lun. et jeu.",
      "Every 2 weeks, Mon and Thu",
    ],
    [
      "month",
      every(1, "month"),
      "month",
      "Tous les mois, le 15",
      "Every month on the 15th",
    ],
    [
      "year",
      every(1, "year"),
      "year",
      "Tous les ans, le 15 octobre",
      "Every year on October 15",
    ],
  ])("is said on the line: %s", (_, choice, value, fr, en) => {
    const form = formOn(THURSDAY, choice)
    expect(repeatOptions(form, reader("en")).picked).toBe(value)
    expect(repeatLineText(form, reader("fr"))).toBe(fr)
    expect(repeatLineText(form, reader("en"))).toBe(en)
  })

  it("has its short name while the form gives no rule", () => {
    const form = { ...formOn(THURSDAY, every(1, "week")), rule: null }
    expect(repeatLineText(form, reader("en"))).toBe("Every week")
    const custom = { ...form, choice: every(3, "week") }
    expect(repeatLineText(custom, reader("en"))).toBe("Custom…")
  })
})

describe("what to know about it", () => {
  const says = (
    form: RepeatForm,
    fr: readonly string[],
    en: readonly string[],
  ) => {
    expect(repeatNotes(form, reader("fr")).texts).toEqual(fr)
    expect(repeatNotes(form, reader("en")).texts).toEqual(en)
  }

  it("is nothing most of the time", () => {
    says(formOn(THURSDAY), [], [])
    says(formOn(THURSDAY, every(1, "week")), [], [])
  })

  it("is the first event, when the days leave out the start", () => {
    says(
      formOn("2026-10-13", every(1, "week", [4])),
      ["Le premier événement sera le jeu. 15 octobre 2026."],
      ["The first event will be on Thu, Oct 15, 2026."],
    )
  })

  it.each([
    ["2026-10-29", "29", "29th"],
    ["2026-10-30", "30", "30th"],
    ["2026-10-31", "31", "31st"],
  ])("is the months that %s skips", (day, fr, en) => {
    says(
      formOn(day, every(1, "month")),
      [`Les mois sans ${fr} sont ignorés.`],
      [`Months without a ${en} are skipped.`],
    )
  })

  it("is the years that February 29 skips", () => {
    says(
      formOn("2028-02-29", every(1, "year")),
      ["Les années sans 29 février sont ignorées."],
      ["Years without a February 29 are skipped."],
    )
  })

  it("is the dates that go with Never", () => {
    const form = formOn(THURSDAY)
    says(
      { ...form, stops: { hasDatesThatStay: false } },
      ["Les dates suivantes seront supprimées."],
      ["The following dates will be deleted."],
    )
    says(
      { ...form, stops: { hasDatesThatStay: true } },
      [
        "Les dates suivantes seront supprimées, sauf celles que vous avez modifiées ou qui ont des tâches.",
      ],
      [
        "The following dates will be deleted, except the ones you changed or that have tasks.",
      ],
    )
  })

  it("is only that no date is left, when none is", () => {
    const form: RepeatForm = {
      ...formOn("2026-10-31", every(1, "month")),
      error: "noDates",
    }
    says(
      form,
      ["Aucune date avec cette répétition. Changez les jours ou la fin."],
      ["No dates with this repeat. Change the days or the end."],
    )
    expect(repeatNotes(form, reader("en")).isError).toBe(true)
  })
})
