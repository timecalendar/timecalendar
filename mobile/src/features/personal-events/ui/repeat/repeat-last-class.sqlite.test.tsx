/** @jest-environment ./jest/node-environment.js */

import { fireEvent, within } from "@testing-library/react-native"
import { format } from "date-fns/format"

import { calendarEvents, db, personalEvents } from "@/db"
import { readLastClassDay } from "@/features/calendar/data/last-class"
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
import { questionOn, questionTakesAnswers } from "@/test-support/question"
import {
  type FormView,
  openForm,
  receive,
  repeatOn,
  tooLong,
  turnSwitch,
} from "@/test-support/repeat-form"
import {
  classRow,
  insertCalendars,
  saveEvents,
} from "@/test-support/task-database"
import { BASKET, otherRule } from "@/test-support/weekly-series"
import { Colors } from "@/theme"

// "Jusqu'au dernier cours" and the ends that come back, on the real form.

jest.mock("@/features/calendar/data/last-class", () => {
  const actual = jest.requireActual<{ readLastClassDay: () => unknown }>(
    "@/features/calendar/data/last-class",
  )
  return { readLastClassDay: jest.fn(actual.readLastClassDay) }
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
  setString(SETTINGS_KEYS.timezone, "Europe/Paris")
  mockWindow.mockReturnValue(PHONE)
  // A Thursday.
  mockParams.mockReturnValue({ prefillDay: "2026-10-15" })
  insertCalendars("cal-1")
})

/** The timetable has classes from this day on, to the other one. */
const classesUntil = (day: string) =>
  db
    .insert(calendarEvents)
    .values(
      ["2026-10-05", day].map((on) =>
        classRow({
          uid: on,
          start: `${on}T09:00:00.000Z`,
          end: `${on}T11:00:00.000Z`,
        }),
      ),
    )
    .run()

const NAMES = {
  en: "Until your last class, Dec\u00a018,\u00a02026",
  fr: "Jusqu’au dernier cours, le 18\u00a0déc.\u00a02026",
}

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)
  const { pick, openEnd, pickEnd, typeTimes, apply, save, endId, endSays } =
    repeatOn(os)
  const question = questionOn(os)
  beforeEach(question.forget)

  const action = (view: FormView) => view.queryByTestId(endId("last-class"))
  /** The day of the end, which the dialog of Android says while it is open. */
  const endDay = (view: FormView): string => {
    const field = view.getByTestId(endId("day"))
    const written = String(within(field).getByText(/20\d\d/u).children[0])
    return os === "ios" ? format(new Date(written), "MMM d, yyyy") : written
  }
  const LAST = "Dec 18, 2026"
  const PROPOSED = "Jan 15, 2027"

  const openSeries = () => {
    saveEvents({ rows: [BASKET], marks: [] })
    mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-29" })
    return openForm()
  }
  /** The day of the end, with nothing left open. */
  const lastDay = async (view: FormView) => {
    if (os === "android") await openEnd(view)
    const day = endDay(view)
    if (os === "android")
      await fireEvent.press(view.getByTestId(endId("cancel")))
    return day
  }
  const pickDay = (view: FormView, picker: string, day: string) =>
    fireEvent(
      view.getByTestId(picker),
      "valueChange",
      {},
      new Date(`${day}T12:00`),
    )
  /** On Android the dialog of the end is open. */
  const pickEndDay = async (view: FormView, day: string) => {
    if (os === "android") await fireEvent.press(view.getByTestId(endId("day")))
    await pickDay(view, endId(os === "ios" ? "day" : "calendar"), day)
  }
  const stored = () => {
    const [{ location, repeat } = BASKET] = db
      .select()
      .from(personalEvents)
      .all()
    return { location, repeat }
  }

  it.each(["en", "fr"] as const)(
    "ends the event with the classes in one press, in %s",
    async (language) => {
      classesUntil("2026-12-18")
      await i18n.changeLanguage(language)
      try {
        const view = await openForm()
        await pick(view, "week")
        expect(action(view)).toBeNull()
        await pickEnd(view, "date")
        const button = view.getByRole("button", { name: NAMES[language] })
        expect(button).toBe(action(view))
        await fireEvent.press(button)
        expect(action(view)).toBeNull()
        if (language === "en") expect(endDay(view)).toContain(LAST)
        await apply(view)
        // Friday has no practice: the last one is the day before.
        const said = { en: /10 events/u, fr: /10 événements/u }[language]
        if (os === "ios") expect(view.getByText(said)).toBeOnTheScreen()
      } finally {
        await i18n.changeLanguage("en")
      }
    },
  )

  it.each([
    ["the school gives the next weeks only", "2026-11-11"],
    ["the classes end before the event starts", "2026-10-09"],
  ])("offers nothing when %s", async (_, last) => {
    classesUntil(last)
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "date")
    expect(endDay(view)).toContain(PROPOSED)
    expect(action(view)).toBeNull()
  })

  it("offers nothing without a class, or for another end", async () => {
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "date")
    expect(action(view)).toBeNull()
    await apply(view)
    classesUntil("2026-12-18")
    await pickEnd(view, "times")
    expect(action(view)).toBeNull()
  })

  it("offers nothing under the end that a series has", async () => {
    classesUntil("2027-02-05")
    saveEvents({ rows: [BASKET], marks: [] })
    mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-29" })
    const view = await openForm()
    if (os === "android") await openEnd(view)
    expect(endDay(view)).toContain("Dec 17, 2026")
    expect(action(view)).toBeNull()
  })

  describe("on a series that another device makes longer", () => {
    const longer = () =>
      receive([{ ...BASKET, repeat: otherRule({ until: "2026-12-24" }) }])
    const savesTheRoom = async (view: FormView) => {
      await fireEvent.changeText(
        view.getByTestId("personal-event-location-input"),
        "Pool",
      )
      await questionTakesAnswers()
      await save(view)
      await question.answer(view, "all")
      expect(stored().location).toBe("Pool")
    }

    it.each([
      ["after", "times"],
      ["after", "never"],
      ["before", "times"],
    ] as const)(
      "keeps its new end when the change comes %s the way back from %s",
      async (when, kind) => {
        const view = await openSeries()
        await pickEnd(view, kind)
        await apply(view)
        if (when === "before") await longer()
        await pickEnd(view, "date")
        await apply(view)
        if (when === "after") {
          expect(await lastDay(view)).toContain("Dec 17, 2026")
          await longer()
        }
        expect(await lastDay(view)).toContain("Dec 24, 2026")
        await savesTheRoom(view)
        expect(stored().repeat).toContain("2026-12-24")
      },
    )

    it("keeps its new end when the student had put the old one back", async () => {
      const view = await openSeries()
      if (os === "android") await openEnd(view)
      await pickEndDay(view, "2026-12-10")
      expect(endDay(view)).toContain("Dec 10, 2026")
      await pickEndDay(view, "2026-12-17")
      await pickEnd(view, "times")
      await apply(view)
      await longer()
      await pickEnd(view, "date")
      await apply(view)
      expect(await lastDay(view)).toContain("Dec 24, 2026")
      await savesTheRoom(view)
      expect(stored().repeat).toContain("2026-12-24")
    })

    it("keeps the last class that the student took", async () => {
      classesUntil("2026-12-11")
      const view = await openSeries()
      await pickEnd(view, "times")
      await pickEnd(view, "date")
      // Its own end is back, and the student did ask for a date.
      await fireEvent.press(view.getByTestId(endId("last-class")))
      await pickEnd(view, "times")
      await pickEnd(view, "date")
      await apply(view)
      await longer()
      expect(await lastDay(view)).toContain("Dec 11, 2026")
    })
  })

  it("proposes three months for a date that is before the new start", async () => {
    const view = await openSeries()
    if (os === "android") await openEnd(view)
    await pickEndDay(view, "2026-11-05")
    await pickEnd(view, "times")
    await apply(view)
    const start = "personal-event-start-picker"
    if (os === "ios") await pickDay(view, start, "2026-11-06")
    else {
      await fireEvent.press(view.getByTestId(`${start}-date`))
      const calendar = { includeHiddenElements: true }
      await fireEvent(
        view.getByRole("adjustable", calendar),
        "valueChange",
        {},
        new Date("2026-11-06T18:00"),
      )
    }
    await pickEnd(view, "date")
    expect(endDay(view)).toContain("Feb 6, 2027")
  })

  describe("on a series that another device deletes", () => {
    const openDeleted = async () => {
      const view = await openSeries()
      await receive([])
      await tooLong()
      expect(await lastDay(view)).toContain("Dec 17, 2026")
      return view
    }

    it("is added again without an end once Never is picked", async () => {
      const view = await openDeleted()
      await pickEnd(view, "never")
      await apply(view)
      endSays(view, "Never")
      await save(view)
      expect(JSON.parse(stored().repeat ?? "")).toMatchObject({
        from: "2026-10-29",
        until: null,
      })
    })

    it("has its own end again after another kind", async () => {
      const view = await openDeleted()
      await pickEnd(view, "times")
      await apply(view)
      await pickEnd(view, "date")
      expect(endDay(view)).toContain("Dec 17, 2026")
      await apply(view)
      await save(view)
      expect(stored().repeat).toContain("2026-12-17")
    })
  })

  it("reads the classes again each time a date is asked for", async () => {
    classesUntil("2026-12-18")
    const read = jest.mocked(readLastClassDay)
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "times")
    await apply(view)
    await openEnd(view)
    expect(read).not.toHaveBeenCalled()

    await fireEvent.press(view.getByTestId(endId("date")))
    expect(view.getByRole("button", { name: NAMES.en })).toBeOnTheScreen()
    db.delete(calendarEvents).run()
    classesUntil("2027-02-05")
    await pickEnd(view, "times")
    await pickEnd(view, "date")
    expect(read).toHaveBeenCalledTimes(2)
    const name = /last class, Feb\s5,\s2027/u
    expect(view.getByRole("button", { name })).toBeOnTheScreen()
  })

  it("reads the classes once, and only for an end by date", async () => {
    classesUntil("2026-12-18")
    const read = jest.mocked(readLastClassDay)
    const type = async (view: FormView, text: string) => {
      for (let end = 1; end <= text.length; end += 1)
        await fireEvent.changeText(
          view.getByTestId("personal-event-title-input"),
          text.slice(0, end),
        )
    }
    const view = await openForm()
    await type(view, "Basket")
    await pick(view, "week")
    expect(read).not.toHaveBeenCalled()
    await pickEnd(view, "date")
    await apply(view)
    await type(view, "Handball")
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("has again the day and the number that were given", async () => {
    classesUntil("2026-12-18")
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "date")
    await fireEvent.press(view.getByTestId(endId("last-class")))
    await apply(view)
    await pickEnd(view, "times")
    await typeTimes(view, 12)
    await apply(view)
    await pickEnd(view, "never")
    await apply(view)

    await pickEnd(view, "date")
    expect(endDay(view)).toContain(LAST)
    await apply(view)
    await pickEnd(view, "times")
    const count = view.getByTestId(endId("count"))
    if (os === "ios")
      expect(count).toHaveAccessibilityValue({ text: "12 times" })
    else expect(count).toHaveDisplayValue("12 times")
  })
})

describe("on an iPhone", () => {
  usePlatform("ios")
  const { pick, pickEnd, endId } = repeatOn("ios")

  it("has a row of its own under the date, without its icon for the largest text", async () => {
    classesUntil("2026-12-18")
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "date")
    const row = () => view.getByTestId(endId("last-class"))
    expect(row()).toHaveStyle({ minHeight: 52 })
    // It is something to press, and says so by its color.
    expect(within(row()).getByText(NAMES.en)).toHaveStyle({
      color: Colors.light.onPrimarySoft,
    })
    const width = () => row().children.length
    const withIcon = width()
    mockWindow.mockReturnValue({ ...PHONE, fontScale: 3 })
    await fireEvent.changeText(
      view.getByTestId("personal-event-title-input"),
      "Basket",
    )
    expect(width()).toBe(withIcon - 1)
  })
})

describe("on Android", () => {
  usePlatform("android")
  const { pick, openEnd, pickEnd, apply, endId, endSays } = repeatOn("android")
  const part = (view: FormView, id: string) => view.getByTestId(endId(id))

  const openWeekly = async () => {
    classesUntil("2026-12-18")
    const view = await openForm()
    await pick(view, "week")
    return view
  }

  it("keeps the last day before Apply is drawn, and none after Cancel", async () => {
    const view = await openWeekly()
    await pickEnd(view, "date")
    expect(part(view, "last-class").props.colors).toEqual({
      contentColor: Colors.light.onPrimarySoft,
    })
    await fireEvent.press(part(view, "last-class"))
    await fireEvent.press(part(view, "cancel"))
    endSays(view, "Never")

    await pickEnd(view, "date")
    expect(part(view, "day")).toHaveAccessibleName(/Jan 15/u)
    await pressTogether(part(view, "last-class"), part(view, "confirm"))
    endSays(view, "Fri, Dec 18, 2026")
  })

  it("reads the classes again when its dialog opens on a date", async () => {
    const view = await openWeekly()
    await pickEnd(view, "date")
    await apply(view)
    db.delete(calendarEvents).run()
    await openEnd(view)
    expect(view.queryByTestId(endId("last-class"))).toBeNull()
    expect(readLastClassDay).toHaveBeenCalledTimes(2)
  })

  it("has again the number of a tap that was not drawn yet", async () => {
    const view = await openWeekly()
    await pickEnd(view, "times")
    await pressTogether(part(view, "count-increase"), part(view, "never"))
    await fireEvent.press(part(view, "times"))
    expect(part(view, "count")).toHaveDisplayValue("11 times")
    await apply(view)
    endSays(view, "After 11 times")
  })
})
