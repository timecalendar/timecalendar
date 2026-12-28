/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent } from "@testing-library/react-native"
import * as events from "@timecalendar/client-core/events"
import { AccessibilityInfo, Alert, Keyboard } from "react-native"

import { inOnePiece } from "@/features/calendar/data"
import { SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { setString } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { pressTogether } from "@/test-support/press-together"
import {
  type FormView,
  openForm,
  receive,
  repeatOn,
  tooLong,
  turnSwitch,
  WITHOUT_THE_29TH,
} from "@/test-support/repeat-form"
import { saveEvents } from "@/test-support/task-database"
import { BASKET, ON_FRIDAY } from "@/test-support/weekly-series"

// "Fin de la répétition" on the real form, with a real database.

jest.mock("@timecalendar/client-core/events", () => {
  const actual = jest.requireActual<typeof events>(
    "@timecalendar/client-core/events",
  )
  return {
    ...actual,
    readRepeatForm: jest.fn(actual.readRepeatForm),
    questionOfSeriesEdit: jest.fn(actual.questionOfSeriesEdit),
  }
})
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.mock("expo-application", () => ({
  applicationId: "app.test",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "1",
}))
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
const mockParams = jest.fn((): object => ({}))
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams(),
  router: { back: jest.fn() },
  useFocusEffect: jest.fn(),
  useNavigation: jest.requireActual("@/test-support/form-sheet")
    .mockUseNavigation,
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const PHONE = { width: 412, height: 915, scale: 2, fontScale: 1 }
const mockWindow = jest.fn(() => PHONE)
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow(),
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
  // The days of the tests are those of Paris, wherever the phone is.
  setString(SETTINGS_KEYS.timezone, "Europe/Paris")
  mockWindow.mockReturnValue(PHONE)
  // A Thursday.
  mockParams.mockReturnValue({ prefillDay: "2029-10-18" })
})

const onBasket = (day: string) => {
  saveEvents({ rows: [BASKET], marks: [] })
  mockParams.mockReturnValue({ uid: BASKET.uid, day })
}
const NOTE = "personal-event-repeat-end-note"
const END = "personal-event-repeat-end"
describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)
  const {
    pick,
    pickEnd,
    typeTimes,
    apply,
    openEnd,
    endId,
    endSays,
    says,
    cancel,
  } = repeatOn(os)

  it("has a line once the event repeats, and none before or after", async () => {
    const view = await openForm()
    expect(view.queryByTestId(END)).toBeNull()
    await pick(view, "week")
    endSays(view, "Never")
    await pick(view, "never")
    expect(view.queryByTestId(END)).toBeNull()
  })

  it("closes the keyboard", async () => {
    const view = await openForm()
    await pick(view, "week")
    const dismiss = jest.spyOn(Keyboard, "dismiss")
    await pickEnd(view, "times")
    expect(dismiss).toHaveBeenCalledTimes(1)
    dismiss.mockRestore()
  })

  it("keeps the end that is picked again", async () => {
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "times")
    await typeTimes(view, 12)
    await apply(view)
    await pickEnd(view, "times")
    await apply(view)
    const says12 = () =>
      os === "android"
        ? endSays(view, "After 12 times")
        : expect(view.getByTestId(endId("count"))).toHaveAccessibilityValue({
            text: "12 times",
          })
    says12()
    // Another rule keeps it too.
    await pick(view, "twoWeeks")
    says12()
  })

  it("is the one of the series on its date, which is not a change", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
    onBasket("2026-10-29")
    const view = await openForm()
    if (os === "android") endSays(view, "Thu, Dec 17, 2026")
    else expect(view.getByTestId(NOTE)).toHaveTextContent("8 events")
    await openEnd(view)
    await apply(view)
    await cancel(view)
    expect(alert).not.toHaveBeenCalled()
    alert.mockRestore()
  })

  it("asks before a new end is lost", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
    onBasket("2026-10-29")
    const view = await openForm()
    await pickEnd(view, "never")
    await apply(view)
    endSays(view, "Never")
    await cancel(view)
    expect(alert).toHaveBeenCalledTimes(1)
    alert.mockRestore()
  })

  it("closes its list when the date goes away alone", async () => {
    onBasket("2026-10-29")
    const view = await openForm()
    await openEnd(view)
    expect(view.getByTestId(endId("times"))).toBeOnTheScreen()
    await receive([BASKET], WITHOUT_THE_29TH)
    await tooLong()
    expect(view.queryByTestId(endId("times"))).toBeNull()
    says(view, "Never")
    // Picked again, it starts without an end, and without the list.
    await pick(view, "week")
    endSays(view, "Never")
    expect(view.queryByTestId(endId("times"))).toBeNull()
  })

  it("says that the end is before a start that moved", async () => {
    mockParams.mockReturnValue({ prefillDay: "2029-09-20" })
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "date")
    await apply(view)
    const picker = "personal-event-start-picker"
    // Both calendars give a day of January 2030, after the end on 20 December.
    if (os === "ios") await fireEvent.press(view.getByTestId(picker))
    else {
      await fireEvent.press(view.getByTestId(`${picker}-date`))
      const calendar = { includeHiddenElements: true }
      await fireEvent.press(view.getByRole("adjustable", calendar))
    }
    expect(view.getByTestId(NOTE)).toHaveTextContent(
      "The end must be after the start.",
    )
    if (os === "android") return
    // The picker keeps the end that is wrong: a first day would move it without a word.
    expect(view.getByTestId(endId("day")).props.range).toBeUndefined()
  })

  it.each([
    ["the day before", "2026-10-21", "Wed Oct 21 2026"],
    ["the day after", "2026-10-23", "Fri Oct 23 2026"],
  ])(
    "can end on the day of a date moved to %s, and not before",
    async (_, moved, earliest) => {
      const at = (hour: string) => `${moved}T${hour}:00.000Z`
      const row = { startsAt: at("16:30"), endsAt: at("18:00") }
      saveEvents({ rows: [BASKET, { ...ON_FRIDAY, ...row }], marks: [] })
      mockParams.mockReturnValue({ uid: ON_FRIDAY.uid, day: "2026-10-22" })
      const view = await openForm()
      const firstDay = async () => {
        if (os === "ios")
          return view.getByTestId(endId("day")).props.range.start as Date
        await openEnd(view)
        await fireEvent.press(view.getByTestId(endId("day")))
        return view.getByTestId(endId("calendar")).props.minimumDate as Date
      }
      expect((await firstDay()).toDateString()).toBe(earliest)
    },
  )

  describe("a letter of the title", () => {
    const { readRepeatForm, questionOfSeriesEdit } = jest.mocked(events)
    const reads = () => [
      readRepeatForm.mock.calls.length,
      questionOfSeriesEdit.mock.calls.length,
    ]
    const type = async (view: FormView, text: string) => {
      for (let end = 1; end <= text.length; end += 1)
        await fireEvent.changeText(
          view.getByTestId("personal-event-title-input"),
          text.slice(0, end),
        )
    }

    it.each([
      ["a new event", () => {}],
      ["a date of a series", () => onBasket("2026-10-29")],
    ])("reads the series no more, on %s", async (_, start) => {
      start()
      const view = await openForm()
      await pick(view, "twoWeeks")
      const before = reads()
      await type(view, "Handball")
      expect(reads()).toEqual(before)
      await pick(view, "week")
      expect(readRepeatForm.mock.calls.length).toBeGreaterThan(before[0]!)
    })
  })
})

describe("on an iPhone", () => {
  usePlatform("ios")
  const { pick, pickEnd, typeTimes, endId, endSays } = repeatOn("ios")

  it.each([
    [
      "en",
      "End repeat",
      "On a date",
      "Until",
      "11 events Last date: Thu, Dec 27, 2029",
    ],
    [
      "fr",
      "Fin de la répétition",
      "À une date",
      "Jusqu’au",
      "11 événements Dernière date : jeu. 27 déc. 2029",
    ],
  ])("ends on a date, in %s", async (language, label, kind, until, note) => {
    await i18n.changeLanguage(language)
    try {
      const view = await openForm()
      await pick(view, "week")
      await pickEnd(view, "date")
      endSays(view, `${label}${kind}`)
      const picker = () => view.getByTestId(endId("day"))
      expect(picker().props.accessibilityLabel).toBe(until)
      const { start } = picker().props.range as { start: Date }
      expect(start.toDateString()).toBe("Thu Oct 18 2029")
      // Three months later, until the student picks another day.
      expect(view.getByTestId(NOTE)).toHaveTextContent(/^14 /u)
      await fireEvent.press(picker())
      expect(view.getByTestId(NOTE)).toHaveTextContent(note)
    } finally {
      await i18n.changeLanguage("en")
    }
  })

  it.each([
    [
      "en",
      "Number of times",
      "After",
      "11 times",
      "Last date: Thu, Dec 27, 2029",
    ],
    [
      "fr",
      "Nombre de fois",
      "Après",
      "11 fois",
      "Dernière date : jeu. 27 déc. 2029",
    ],
  ])(
    "ends after a number, in %s",
    async (language, kind, after, count, note) => {
      await i18n.changeLanguage(language)
      try {
        const view = await openForm()
        await pick(view, "week")
        await pickEnd(view, "times")
        endSays(view, kind)
        expect(view.getByTestId(endId("count"))).toHaveAccessibilityValue({
          now: 10,
          min: 1,
          max: 365,
        })
        expect(view.getByTestId(endId("count"))).toHaveAccessibleName(kind)
        await typeTimes(view, 11)
        // The buttons have the name and the number: beside them, both are only seen.
        const cell = view.getByTestId("personal-event-repeat-end-value-cell")
        expect(cell).toHaveTextContent(`${after}${count}`)
        expect(view.queryByText(after)).toBeNull()
        expect(view.queryByText(count)).toBeNull()
        expect(view.getByTestId(NOTE)).toHaveTextContent(note)
      } finally {
        await i18n.changeLanguage("en")
      }
    },
  )

  it("says each new last date to the screen reader", async () => {
    const announce = jest.mocked(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    )
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "times")
    await typeTimes(view, 11)
    await typeTimes(view, 10)
    expect(announce.mock.calls.map(([text]) => text)).toEqual([
      `Last date: ${inOnePiece("Thu, Dec 20, 2029")}`,
      `Last date: ${inOnePiece("Thu, Dec 27, 2029")}`,
      `Last date: ${inOnePiece("Thu, Dec 20, 2029")}`,
    ])
  })
})

describe("on Android", () => {
  usePlatform("android")
  const { pick, openEnd, pickEnd, typeTimes, apply, endId, endSays } =
    repeatOn("android")
  const DIALOG = `${END}-choices`

  it("counts nothing before Apply", async () => {
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "times")
    await typeTimes(view, 12)
    endSays(view, "Never")
    await fireEvent.press(view.getByTestId(endId("cancel")))
    endSays(view, "Never")
    // The dialog starts again from what the form has.
    await openEnd(view)
    expect(view.getByTestId(endId("never"))).toBeSelected()
    await fireEvent(view.getByTestId(DIALOG), "dismissRequest")
    expect(view.queryByTestId(DIALOG)).toBeNull()
  })

  it.each([
    [
      "en",
      "Last date: Thu, Jan 3, 2030",
      "After 12 times",
      "12 events Last date: Thu, Jan 3, 2030",
      "Sat, Jan 5, 2030",
    ],
    [
      "fr",
      "Dernière date : jeu. 3 janvier 2030",
      "Après 12 fois",
      "12 événements Dernière date : jeu. 3 janvier 2030",
      "sam. 5 janvier 2030",
    ],
  ])(
    "says what each end gives, in %s",
    async (language, last, after, events, day) => {
      await i18n.changeLanguage(language)
      try {
        const view = await openForm()
        await pick(view, "week")
        await pickEnd(view, "times")
        await typeTimes(view, 12)
        expect(view.getByText(last)).toBeOnTheScreen()
        await apply(view)
        endSays(view, after)
        // The form says nothing more: the dialog has it.
        expect(view.queryByTestId(NOTE)).toBeNull()

        await pickEnd(view, "date")
        await fireEvent.press(view.getByTestId(endId("day")))
        const calendar = view.getByTestId(endId("calendar"))
        expect(calendar.props.minimumDate.toDateString()).toBe(
          "Thu Oct 18 2029",
        )
        await fireEvent.press(calendar)
        expect(view.queryByTestId(endId("calendar"))).toBeNull()
        expect(view.getByText(events)).toBeOnTheScreen()
        await apply(view)
        endSays(view, day)
      } finally {
        await i18n.changeLanguage("en")
      }
    },
  )

  it("applies the last thing done, also before it is drawn", async () => {
    const view = await openForm()
    await pick(view, "week")
    await openEnd(view)
    const part = (id: string) => view.getByTestId(endId(id))
    await pressTogether(part("times"), part("confirm"))
    endSays(view, "After 10 times")

    await openEnd(view)
    await pressTogether(part("count-increase"), part("confirm"))
    endSays(view, "After 11 times")
  })

  it("stays open for an end after 2199, before it is drawn too", async () => {
    const view = await openForm()
    await pick(view, "year")
    await pickEnd(view, "times")
    const { onClick } = view.getByTestId(endId("confirm")).props as {
      onClick: (event: object) => void
    }
    const field = view.getByTestId(endId("count"))
    await fireEvent(field, "focus")
    await act(async () => {
      ;(field.props as { onChangeText: (text: string) => void }).onChangeText(
        "365",
      )
      onClick({})
    })
    expect(view.getByText("Choose a smaller number.")).toBeOnTheScreen()
    endSays(view, "Never")
  })

  it("keeps the last number that was whole", async () => {
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "times")
    await fireEvent(view.getByTestId(endId("count")), "focus")
    await fireEvent.changeText(view.getByTestId(endId("count")), "")
    expect(view.getByTestId(endId("confirm"))).toBeEnabled()
    await apply(view)
    endSays(view, "After 10 times")
  })

  it("waits for a smaller number after 2199", async () => {
    const view = await openForm()
    await pick(view, "year")
    await pickEnd(view, "times")
    await typeTimes(view, 365)
    expect(view.getByText("Choose a smaller number.")).toBeOnTheScreen()
    expect(view.getByTestId(endId("confirm"))).toBeDisabled()
    await typeTimes(view, 5)
    expect(view.getByTestId(endId("confirm"))).toBeEnabled()
  })

  it("says each new last date to the screen reader, not the first one", async () => {
    onBasket("2026-10-29")
    const announce = jest.mocked(AccessibilityInfo.announceForAccessibility)
    const view = await openForm()
    await openEnd(view)
    expect(announce).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId(endId("times")))
    await fireEvent.press(view.getByTestId(endId("date")))
    expect(announce.mock.calls.map(([text]) => text)).toEqual([
      `Last date: ${inOnePiece("Thu, Dec 31, 2026")}`,
      // Its own end is back: it is the last date, so the line does not say it twice.
      "8 events",
    ])
  })

  it.each([
    [360, 1, "365 times"],
    [360, 2, "365 times"],
    [320, 1, "365 times"],
    // Its room between the two buttons is too small there.
    [320, 2, "365"],
  ])("writes 365 at %i dp, text × %i: %s", async (width, fontScale, text) => {
    mockWindow.mockReturnValue({ ...PHONE, width, fontScale })
    const view = await openForm()
    await pick(view, "day")
    await pickEnd(view, "times")
    await typeTimes(view, 365)
    await fireEvent(view.getByTestId(endId("count")), "blur")
    expect(view.getByTestId(endId("count"))).toHaveDisplayValue(text)
  })
})
