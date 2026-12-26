import {
  intlClock,
  readRepeatForm,
  type RepeatChoice,
  type RepeatEnd,
  type RepeatForm,
} from "@timecalendar/client-core/events"
import { fromZonedTime } from "date-fns-tz"

import { formatShortDay, inOnePiece } from "@/features/calendar/data"
import i18n from "@/i18n"

import {
  endLineText,
  endNote,
  plainEndNote,
  repeatLineText,
  repeatNotes,
  repeatOptions,
  repeatProblem,
  shortEndDay,
} from "./repeat-form-words"

// The sentences of R1 and R2 in `docs/projects/repeating-events/screens.md`.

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
function formOn(
  day: string,
  choice: RepeatChoice | null = null,
  end?: RepeatEnd,
) {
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
    repeat: { choice, ...(end && { end }) },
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
      [`Le premier événement sera le ${inOnePiece("jeu. 15 octobre 2026")}.`],
      [`The first event will be on ${inOnePiece("Thu, Oct 15, 2026")}.`],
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

it.each<[RepeatForm["error"], string | null, string | null]>([
  [null, null, null],
  [
    "noDates",
    "Aucune date avec cette répétition. Changez les jours ou la fin.",
    "No dates with this repeat. Change the days or the end.",
  ],
  [
    "endBeforeStart",
    "La fin doit être après le début.",
    "The end must be after the start.",
  ],
])("says why it cannot be saved: %s", (error, fr, en) => {
  const form = {
    ...formOn(THURSDAY, every(1, "week")),
    end: { by: "date", day: THURSDAY } as const,
    error,
  }
  expect(LANGUAGES.map((one) => repeatProblem(form, reader(one)))).toEqual([
    fr,
    en,
  ])
})

describe("the end", () => {
  const WEEKLY = every(1, "week")
  const until = (day: string | null): RepeatEnd => ({ by: "date", day })
  const after = (times: number): RepeatEnd => ({ by: "times", times })
  const note = (locale: Language, end: RepeatEnd, choice = WEEKLY) => {
    const said = endNote(formOn(THURSDAY, choice, end), reader(locale))
    return said && plainEndNote(said)
  }

  it.each<[RepeatEnd, string, string]>([
    [{ by: "never" }, "Jamais", "Never"],
    [until("2026-10-01"), "jeu. 1er octobre 2026", "Thu, Oct 1, 2026"],
    [after(10), "Après 10 fois", "After 10 times"],
    [after(1), "Après 1 fois", "After 1 time"],
  ])("is said on the line of Android: %j", (end, fr, en) => {
    expect(endLineText(end, reader("fr"))).toBe(fr)
    expect(endLineText(end, reader("en"))).toBe(en)
  })

  it("is short on the button of its date", () => {
    expect(shortEndDay("2027-01-01", reader("fr"))).toBe("ven. 1er janv. 2027")
    expect(shortEndDay("2027-01-01", reader("en"))).toBe("Fri, Jan 1, 2027")
  })

  it.each<[string, RepeatEnd, string | null, string | null]>([
    ["nothing without an end", { by: "never" }, null, null],
    [
      "how many events, when the last one is on that day",
      until("2026-12-17"),
      "10 événements",
      "10 events",
    ],
    [
      "how many events and the last date, when it is before",
      until("2026-12-20"),
      `10 événements · Dernière date : ${inOnePiece("jeu. 17 décembre 2026")}`,
      `10 events · Last date: ${inOnePiece("Thu, Dec 17, 2026")}`,
    ],
    ["one event", until("2026-10-15"), "1 événement", "1 event"],
    [
      "the last date of a number of times",
      after(10),
      `Dernière date : ${inOnePiece("jeu. 17 décembre 2026")}`,
      `Last date: ${inOnePiece("Thu, Dec 17, 2026")}`,
    ],
    [
      "a last date on the first of a month",
      after(8),
      `Dernière date : ${inOnePiece("jeu. 3 décembre 2026")}`,
      `Last date: ${inOnePiece("Thu, Dec 3, 2026")}`,
    ],
    [
      "that a date is missing",
      until(null),
      "Indiquez une date.",
      "Enter a date.",
    ],
    [
      "that it is before the start",
      until("2026-10-14"),
      "La fin doit être après le début.",
      "The end must be after the start.",
    ],
  ])("says %s", (_, end, fr, en) => {
    expect(note("fr", end)).toBe(fr)
    expect(note("en", end)).toBe(en)
  })

  it("says that a number is too large, after 2199", () => {
    const yearly = every(1, "year")
    expect(note("fr", after(365), yearly)).toBe(
      "Choisissez un nombre plus petit.",
    )
    expect(note("en", after(365), yearly)).toBe("Choose a smaller number.")
    const form = formOn(THURSDAY, yearly, after(365))
    expect(endNote(form, reader("en"))?.isError).toBe(true)
  })

  it("has a short month on iPhone, and the last date apart", () => {
    const form = formOn(THURSDAY, WEEKLY, after(12))
    expect(endNote(form, reader("fr"), formatShortDay)).toEqual({
      text: "Dernière date : ",
      strong: inOnePiece("jeu. 31 déc. 2026"),
      isError: false,
    })
  })

  it("says nothing twice when no date is left", () => {
    const form = { ...formOn(THURSDAY, WEEKLY, after(2)), dates: null }
    expect(endNote({ ...form, error: "noDates" }, reader("en"))).toBeNull()
  })
})
