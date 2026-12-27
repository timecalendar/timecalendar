/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent } from "@testing-library/react-native"

import { db, personalEvents, writeSyncOperations } from "@/db"
import type { PersonalEventRow } from "@/features/personal-events"
import { SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { setString } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { closeSheet } from "@/test-support/form-sheet"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { questionOn, questionTakesAnswers } from "@/test-support/question"
import {
  type FormView,
  openForm,
  repeatOn,
  turnSwitch,
} from "@/test-support/repeat-form"
import { shownDates } from "@/test-support/series-requests"
import { saveEvents, screensToFollow } from "@/test-support/task-database"
import {
  BASKET,
  DENTIST,
  ON_FRIDAY,
  otherRule,
  replaces,
} from "@/test-support/weekly-series"

// The date of an open form goes to other days on another device. What the student typed
// stays, and the rest goes with the date. The website tells the same stories in
// `typedByHand.test.tsx`: Basketball, every Thursday, and a night of its own on a Friday.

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
/** The dialogs of Android have no id of their own. */
const DIALOG = "picker-of-android"
/** A picker that gives the moment of the test, and shows the one that it has. */
jest.mock("@/components/chrome/date-time-picker", () => {
  const { Text } = jest.requireActual("react-native")
  const { format } = jest.requireActual("date-fns")
  return {
    DateTimePicker: ({
      value,
      ...props
    }: {
      value: Date
      testID?: string
      onValueChange: (event: object, date: Date) => void
    }) => (
      <Text testID="picker-of-android" {...props}>
        {format(value, "yyyy-MM-dd HH:mm")}
      </Text>
    ),
  }
})

let database: NodeExpoDatabase

const NIGHT: PersonalEventRow = {
  ...ON_FRIDAY,
  uid: "night",
  startsAt: "2026-10-23T21:30:00.000Z",
  endsAt: "2026-10-23T23:00:00.000Z",
}

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
  setString(SETTINGS_KEYS.timezone, "Europe/Paris")
})

/** One for the whole file: a second one would take its questions. */
const onIphone = questionOn("ios")

const START = "personal-event-start-picker"
const END = "personal-event-end-picker"

const openOn = (rows: PersonalEventRow[], params: object) => {
  saveEvents({ rows, marks: [] })
  mockParams.mockReturnValue(params)
  return openForm()
}

const receiveTime = (record: string, startsAt: string, endsAt: string) =>
  act(async () => {
    writeSyncOperations([
      {
        do: "put",
        kind: "personalEvent",
        record,
        fields: { time: { startsAt, endsAt } },
      },
    ])
    await screensToFollow()
  })

const stored = (uid = "night") => {
  const { title, startsAt, endsAt } = db
    .select()
    .from(personalEvents)
    .all()
    .find((row) => row.uid === uid)!
  return [title, startsAt, endsAt]
}

describe("a form whose date goes to another day", () => {
  usePlatform("ios")
  const question = onIphone
  const { save } = repeatOn("ios")
  beforeEach(question.forget)

  const openNight = () =>
    openOn([BASKET, DENTIST, NIGHT], { uid: "night", day: "2026-10-22" })

  /** The same hours on another day before the clocks change: 23:30 to 01:00. */
  const nightOf = (day: number) =>
    [`2026-10-${day}T21:30:00.000Z`, `2026-10-${day}T23:00:00.000Z`] as const
  const moveTo = (day: number) => receiveTime("night", ...nightOf(day))

  /** "2026-10-23 23:30", as the student picks it. */
  const pick = (view: FormView, field: string, text: string) =>
    fireEvent(
      view.getByTestId(field),
      "valueChange",
      {},
      new Date(text.replace(" ", "T")),
    )
  const shows = (view: FormView, start: string, end: string) => {
    expect(view.getByTestId(START)).toHaveTextContent(start)
    expect(view.getByTestId(END)).toHaveTextContent(end)
  }
  const typeTitle = (view: FormView, title: string) =>
    fireEvent.changeText(view.getByTestId("personal-event-title-input"), title)
  /** Without a question: only this date has a new time. */
  const saves = async (view: FormView) => {
    await questionTakesAnswers()
    await save(view)
    expect(question.isAsked(view)).toBe(false)
    expect(closeSheet).toHaveBeenCalledTimes(1)
  }

  it("goes with its date when nothing is typed, and has nothing to save", async () => {
    const view = await openNight()
    shows(view, "2026-10-23 23:30", "2026-10-24 01:00")
    await moveTo(16)
    shows(view, "2026-10-16 23:30", "2026-10-17 01:00")
    await fireEvent.press(view.getByTestId("toolbar-button-xmark"))
    // No question about what would be lost.
    expect(question.isAsked(view)).toBe(false)
    expect(closeSheet).toHaveBeenCalledTimes(1)
    expect(stored()).toEqual(["Basketball", ...nightOf(16)])
  })

  it("saves a title and leaves the date where it is now", async () => {
    const view = await openNight()
    await typeTitle(view, "Match")
    await moveTo(16)
    await save(view)
    // The other dates can take a title.
    await question.answer(view, "this")
    expect(closeSheet).toHaveBeenCalledTimes(1)
    expect(stored()).toEqual(["Match", ...nightOf(16)])
  })

  it("keeps an hour that was typed, on every day where the date goes", async () => {
    const view = await openNight()
    await pick(view, START, "2026-10-23 22:00")
    shows(view, "2026-10-23 22:00", "2026-10-23 23:30")
    await moveTo(16)
    await moveTo(15)
    shows(view, "2026-10-15 22:00", "2026-10-15 23:30")
    await saves(view)
    expect(stored()).toEqual([
      "Basketball",
      "2026-10-15T20:00:00.000Z",
      "2026-10-15T21:30:00.000Z",
    ])
  })

  it("keeps an hour when the date comes to it and leaves", async () => {
    const view = await openNight()
    await pick(view, START, "2026-10-23 23:00")
    const early = [
      "2026-10-23T21:00:00.000Z",
      "2026-10-23T22:30:00.000Z",
    ] as const
    await receiveTime("night", ...early)
    await moveTo(23)
    shows(view, "2026-10-23 23:00", "2026-10-24 00:30")
    await saves(view)
    expect(stored()).toEqual(["Basketball", ...early])
  })

  it("keeps an end that was typed, and the start goes with the date", async () => {
    const view = await openNight()
    await pick(view, END, "2026-10-25 01:00")
    await moveTo(22)
    shows(view, "2026-10-22 23:30", "2026-10-25 01:00")
    // Typed back, it is the one of the date again.
    await moveTo(23)
    await pick(view, END, "2026-10-24 01:00")
    await moveTo(16)
    shows(view, "2026-10-16 23:30", "2026-10-17 01:00")
  })

  it("keeps a day when the date comes to it and leaves", async () => {
    const view = await openNight()
    await pick(view, START, "2026-10-24 23:30")
    await moveTo(24)
    await moveTo(23)
    shows(view, "2026-10-24 23:30", "2026-10-25 01:00")
    await saves(view)
    expect(stored()).toEqual(["Basketball", ...nightOf(24)])
  })

  it("keeps the first day, typed once the date is on another one", async () => {
    const view = await openNight()
    await moveTo(16)
    await pick(view, START, "2026-10-23 23:30")
    await moveTo(23)
    await moveTo(15)
    shows(view, "2026-10-23 23:30", "2026-10-24 01:00")
  })

  it("closes without a question when what was typed is what the date has now", async () => {
    const view = await openNight()
    await pick(view, START, "2026-10-22 23:30")
    await moveTo(22)
    await fireEvent.press(view.getByTestId("toolbar-button-xmark"))
    expect(question.isAsked(view)).toBe(false)
    expect(closeSheet).toHaveBeenCalledTimes(1)
  })

  it("takes a start and an end that are picked before the form is drawn again", async () => {
    const view = await openNight()
    const [start, end] = [START, END].map(
      (field) =>
        view.getByTestId(field).props as {
          onValueChange: (event: object, date: Date) => void
        },
    )
    await act(async () => {
      start?.onValueChange({}, new Date("2026-10-23T22:00"))
      end?.onValueChange({}, new Date("2026-10-24T02:30"))
    })
    shows(view, "2026-10-23 22:00", "2026-10-24 02:30")
    await moveTo(16)
    shows(view, "2026-10-16 22:00", "2026-10-17 02:30")
  })

  it("deletes the date from the day where it is now", async () => {
    const view = await openNight()
    await moveTo(16)
    await fireEvent.press(view.getByTestId("personal-event-delete"))
    await question.answer(view)
    expect(closeSheet).toHaveBeenCalledTimes(1)
    expect(
      db
        .select()
        .from(personalEvents)
        .all()
        .map(({ uid }) => uid),
    ).not.toContain("night")
  })

  it.each([
    ["the day that was picked shows", ["2026-10-28 10:00"], []],
    ["the day of before is picked back", ["2026-10-28 10:00"], [27]],
    ["the day where it went is picked", [], [29]],
  ])(
    "does not delete an event from a day that nobody saw: %s",
    async (_, before, after) => {
      const view = await openOn([DENTIST], { uid: "dentist" })
      await pick(view, START, before[0] ?? "2026-10-30 10:00")
      const there = [
        "2026-10-29T09:00:00.000Z",
        "2026-10-29T09:30:00.000Z",
      ] as const
      await receiveTime("dentist", ...there)
      for (const day of after) await pick(view, START, `2026-10-${day} 10:00`)
      await fireEvent.press(view.getByTestId("personal-event-delete"))
      if (question.isAsked(view)) await question.answer(view)
      expect(stored("dentist")).toEqual(["Dentist", ...there])
      expect(closeSheet).not.toHaveBeenCalled()
      expect(view.getByTestId("personal-event-form-error")).toBeOnTheScreen()
    },
  )

  it("deletes an event from its own day, once another one was picked", async () => {
    const view = await openOn([DENTIST], { uid: "dentist" })
    await receiveTime(
      "dentist",
      "2026-10-29T09:00:00.000Z",
      "2026-10-29T09:30:00.000Z",
    )
    await pick(view, START, "2026-10-28 10:00")
    await fireEvent.press(view.getByTestId("personal-event-delete"))
    await question.answer(view)
    expect(closeSheet).toHaveBeenCalledTimes(1)
    expect(db.select().from(personalEvents).all()).toEqual([])
  })

  it("goes with an event that shows once", async () => {
    const view = await openOn([DENTIST], { uid: "dentist" })
    await receiveTime(
      "dentist",
      "2026-10-29T09:00:00.000Z",
      "2026-10-29T09:30:00.000Z",
    )
    shows(view, "2026-10-29 10:00", "2026-10-29 10:30")
    await typeTitle(view, "Doctor")
    await saves(view)
    expect(stored("dentist")).toEqual([
      "Doctor",
      "2026-10-29T09:00:00.000Z",
      "2026-10-29T09:30:00.000Z",
    ])
  })

  it("counts the days in the zone that the phone displays", async () => {
    setString(SETTINGS_KEYS.timezone, "Asia/Tokyo")
    const view = await openNight()
    // 23:30 in Paris is already the next day there.
    shows(view, "2026-10-24 06:30", "2026-10-24 08:00")
    await pick(view, START, "2026-10-24 07:00")
    await moveTo(16)
    shows(view, "2026-10-17 07:00", "2026-10-17 08:30")
  })

  // On Friday at 17:30 in Paris, and on Saturday at 00:30 in Tokyo. The day before at 23:00
  // is still Friday in Paris. The website tells the same in `typedInAnotherZone.test.tsx`.
  describe("in another zone than the series", () => {
    const eveningOf = (day: string) => ({
      startsAt: `2026-10-${day}T15:30:00.000Z`,
      endsAt: `2026-10-${day}T17:00:00.000Z`,
    })
    const FRIDAYS: PersonalEventRow = {
      ...BASKET,
      repeat: otherRule({ from: "2026-10-09", until: "2026-10-30" }),
      ...eveningOf("09"),
    }
    const OWN: PersonalEventRow = { ...NIGHT, ...eveningOf("23") }
    const DAY_BEFORE = "2026-10-23 23:00"
    const MORNING = "2026-10-24 09:00"

    beforeEach(() => setString(SETTINGS_KEYS.timezone, "Asia/Tokyo"))

    const openThe24th = async (rows: PersonalEventRow[], params: object) => {
      const view = await openOn(rows, params)
      shows(view, "2026-10-24 00:30", "2026-10-24 02:00")
      return view
    }
    const openSeries = () =>
      openThe24th([FRIDAYS], { uid: "basket", day: "2026-10-23" })
    /** 18:30 to 20:00 in Paris. */
    const allStartAnHourLater = () =>
      receiveTime(
        "basket",
        "2026-10-09T16:30:00.000Z",
        "2026-10-09T18:00:00.000Z",
      )
    /** The clocks of Paris change on the 25th. */
    const startsShown = () =>
      shownDates().map(({ date }) => date.startsAt.toISOString().slice(5, 16))

    it.each([
      ["this", ["10-09T16:30", "10-16T16:30", "10-23T14:00", "10-30T17:30"]],
      [
        "following",
        ["10-09T16:30", "10-16T16:30", "10-23T14:00", "10-30T15:00"],
      ],
      ["all", ["10-09T14:00", "10-16T14:00", "10-23T14:00", "10-30T15:00"]],
    ] as const)(
      "saves the day that was typed, for %s",
      async (answer, starts) => {
        const view = await openSeries()
        await pick(view, START, DAY_BEFORE)
        await allStartAnHourLater()
        shows(view, DAY_BEFORE, "2026-10-24 00:30")
        await questionTakesAnswers()
        await save(view)
        await question.answer(view, answer)
        expect(closeSheet).toHaveBeenCalledTimes(1)
        expect(startsShown()).toEqual(starts)
      },
    )

    // 09:00 in Tokyo is 02:00 in Paris, on the day after the evening.
    it.each([
      ["this", ["10-09T16:30", "10-16T16:30", "10-24T00:00", "10-30T17:30"]],
      ["all", ["10-10T00:00", "10-17T00:00", "10-24T00:00", "10-31T01:00"]],
    ] as const)(
      "saves the hour that was typed, for %s",
      async (answer, starts) => {
        const view = await openSeries()
        await pick(view, START, MORNING)
        await allStartAnHourLater()
        shows(view, MORNING, "2026-10-24 10:30")
        await questionTakesAnswers()
        await save(view)
        await question.answer(view, answer)
        expect(closeSheet).toHaveBeenCalledTimes(1)
        expect(startsShown()).toEqual(starts)
      },
    )

    it.each([
      [DAY_BEFORE, "2026-10-24 00:30", "23T14:00", "23T15:30"],
      [MORNING, "2026-10-17 10:30", "17T00:00", "17T01:30"],
    ])(
      "saves what it shows of a date changed alone: %s",
      async (typed, end, startsAt, endsAt) => {
        const view = await openThe24th([BASKET, OWN], {
          uid: "night",
          day: "2026-10-22",
        })
        await pick(view, START, typed)
        const { startsAt: from, endsAt: to } = eveningOf("16")
        await receiveTime("night", from, to)
        const start = typed === MORNING ? "2026-10-17 09:00" : typed
        shows(view, start, end)
        await saves(view)
        expect(stored()).toEqual([
          "Basketball",
          `2026-10-${startsAt}:00.000Z`,
          `2026-10-${endsAt}:00.000Z`,
        ])
      },
    )

    it("says that a day typed on a date changed alone is for this one", async () => {
      const view = await openThe24th([BASKET, OWN], {
        uid: "night",
        day: "2026-10-22",
      })
      await pick(view, START, DAY_BEFORE)
      // The same hour on another day: only the day is still typed.
      await receiveTime(
        "night",
        "2026-10-16T14:00:00.000Z",
        "2026-10-16T15:30:00.000Z",
      )
      shows(view, DAY_BEFORE, "2026-10-24 00:30")
      expect(
        view.getByText("Your changes will apply to this event only."),
      ).toBeOnTheScreen()
    })
  })

  describe("on the night when the clocks change", () => {
    const inMarch = (day: number, start: string, end: string) =>
      [
        `2027-03-${day}T${start}:00.000Z`,
        `2027-03-${day}T${end}:00.000Z`,
      ] as const
    const [startsAt, endsAt] = inMarch(26, "01:15", "02:45")
    const EARLY: PersonalEventRow = {
      ...NIGHT,
      startsAt,
      endsAt,
      partOf: replaces("2027-03-25"),
    }
    const SERIES: PersonalEventRow = {
      ...BASKET,
      repeat: otherRule({ from: "2027-03-11", until: "2027-04-15" }),
      startsAt: "2027-03-11T16:30:00.000Z",
      endsAt: "2027-03-11T18:00:00.000Z",
    }
    const openEarly = () =>
      openOn([SERIES, EARLY], { uid: "night", day: "2027-03-25" })
    // No 02:15 on Sunday 28.
    const move = (day: number) => {
      const start = day === 28 ? "01:15" : "00:15"
      return receiveTime("night", ...inMarch(day, start, "01:45"))
    }

    it("shows the hour of the start again on the next day", async () => {
      const view = await openEarly()
      shows(view, "2027-03-26 02:15", "2027-03-26 03:45")
      await move(28)
      shows(view, "2027-03-28 03:15", "2027-03-28 03:45")
      await pick(view, END, "2027-03-28 05:00")
      await move(29)
      shows(view, "2027-03-29 02:15", "2027-03-29 05:00")
      await saves(view)
      expect(stored()).toEqual(["Basketball", ...inMarch(29, "00:15", "03:00")])
    })

    it("keeps a start of 03:15 typed before, on the day that shows 02:15 there", async () => {
      const view = await openEarly()
      await pick(view, START, "2027-03-26 03:15")
      await receiveTime("night", ...inMarch(28, "08:00", "10:00"))
      shows(view, "2027-03-28 03:15", "2027-03-28 05:15")
      await saves(view)
      expect(stored()).toEqual(["Basketball", ...inMarch(28, "01:15", "03:15")])
    })
  })
})

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)
  const question = os === "ios" ? onIphone : questionOn(os)
  const { save } = repeatOn(os)
  beforeEach(question.forget)

  /** On Android the day and the hour each open a dialog of their own. */
  const pick = async (
    view: FormView,
    [field, part, text]: readonly [string, "date" | "time", string],
  ) => {
    if (os === "android")
      await fireEvent.press(view.getByTestId(`${field}-${part}`))
    const picker = view.getByTestId(os === "android" ? DIALOG : field)
    await fireEvent(picker, "valueChange", {}, new Date(text))
  }

  it("keeps an end that is right again after other days were picked", async () => {
    const morningOf = (day: number) =>
      [`2026-10-${day}T08:30:00.000Z`, `2026-10-${day}T10:00:00.000Z`] as const
    const [startsAt, endsAt] = morningOf(19)
    const view = await openOn([BASKET, { ...NIGHT, startsAt, endsAt }], {
      uid: "night",
      day: "2026-10-22",
    })
    for (const one of [
      [END, "time", "2026-10-19T09:00"],
      [START, "date", "2026-10-18T10:30"],
      [START, "date", "2026-10-19T10:30"],
    ] as const)
      await pick(view, one)
    await receiveTime("night", ...morningOf(17))
    await questionTakesAnswers()
    await save(view)
    expect(question.isAsked(view)).toBe(false)
    expect(closeSheet).toHaveBeenCalledTimes(1)
    expect(stored()).toEqual([
      "Basketball",
      morningOf(17)[0],
      "2026-10-18T07:00:00.000Z",
    ])
  })
})
