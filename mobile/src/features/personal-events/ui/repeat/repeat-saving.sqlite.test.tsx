/** @jest-environment ./jest/node-environment.js */

import { fireEvent } from "@testing-library/react-native"
import { setRenderResult } from "@testing-library/react-native/dist/screen"
import { AccessibilityInfo, ActionSheetIOS } from "react-native"

import { addTask } from "@/features/event-checklists/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { closeSheet } from "@/test-support/form-sheet"
import { renderHeaderSide } from "@/test-support/header-actions"
import {
  holdChanges,
  type NodeExpoDatabase,
} from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { pressTogether } from "@/test-support/press-together"
import { questionOn, questionTakesAnswers } from "@/test-support/question"
import {
  type FormView,
  messageOf,
  openForm,
  receive,
  repeatOn,
  tooLong,
  turnSwitch,
  WITHOUT_THE_29TH,
} from "@/test-support/repeat-form"
import { readContent } from "@/test-support/series-content"
import { linesShown } from "@/test-support/series-requests"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { saveEvents } from "@/test-support/task-database"
import { BASKET, DENTIST, WEEKLY_SERIES } from "@/test-support/weekly-series"

// What "Enregistrer" writes once the student chose under "Répéter", on a real database.
// Basketball is every Thursday from 15 October to 17 December 2026.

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
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date("2026-10-14T08:00:00Z"),
    advanceTimers: true,
    doNotFake: ["queueMicrotask", "nextTick"],
  })
  await i18n.changeLanguage("en")
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
})
afterEach(() => jest.useRealTimers())

const onNewEvent = (prefillDay: string) =>
  mockParams.mockReturnValue({ prefillDay, prefillTitle: "Chess" })
const onDate = (day: string, uid = BASKET.uid) =>
  mockParams.mockReturnValue({ uid, day })
const onSeries = (day: string) => {
  saveEvents({ rows: [BASKET], marks: [] })
  onDate(day)
}
const isClosed = () => expect(closeSheet).toHaveBeenCalledTimes(1)
const isOpen = () => expect(closeSheet).not.toHaveBeenCalled()
const NOT_SAVED =
  /This event changed in the meantime\. Your change was not saved\./u

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)
  const form = repeatOn(os)
  const { pick, pickEnd, typeTimes, apply, save, says } = form
  const question = questionOn(os)
  beforeEach(question.forget)

  /** Picked in the menu, for as many times. */
  const repeats = async (value: string, times: number) => {
    const view = await openForm()
    await pick(view, value)
    await pickEnd(view, "times")
    await typeTimes(view, times)
    await apply(view)
    return view
  }

  const saveTwice = async (view: FormView) => {
    const bar =
      os === "android" &&
      (await renderHeaderSide(stackToolbarMock.screenOptions, "right"))
    const button = bar
      ? bar.getByTestId("personal-event-save")
      : view.getByTestId("toolbar-button-checkmark")
    await pressTogether(button, button)
    setRenderResult(view)
  }
  /** The disk is full for as long as `during` lasts. */
  const withoutRoom = async (during: () => Promise<unknown>) => {
    database.onExecute = (source) => {
      if (/^(insert|update|delete) /iu.test(source))
        throw new Error("disk full")
    }
    try {
      await during()
    } finally {
      database.onExecute = undefined
    }
  }
  const NOT_WRITTEN = /Could not save the event\./u

  const THURSDAYS = [
    "10-15 Basketball",
    "10-22 Basketball",
    "10-29 Basketball",
    "11-05 Basketball",
    "11-12 Basketball",
    "11-19 Basketball",
    "11-26 Basketball",
    "12-03 Basketball",
    "12-10 Basketball",
    "12-17 Basketball",
  ]
  const hidden = (...days: string[]) =>
    days.map((day) => ({
      date: { event: BASKET.uid, day: `2026-${day}` },
      hidden: true,
    }))

  describe("an event that shows once", () => {
    it("is added with its rule, until the last of its dates", async () => {
      // A Friday.
      onNewEvent("2026-10-16")
      const view = await repeats("workdays", 3)
      await save(view)
      isClosed()
      expect(question.isAsked(view)).toBe(false)
      expect(linesShown()).toEqual([
        "10-16 Chess",
        "10-19 Chess",
        "10-20 Chess",
      ])
      expect(readContent().events.map((event) => event.repeat)).toEqual([
        {
          from: "2026-10-16",
          shift: 0,
          every: 1,
          unit: "week",
          weekdays: [1, 2, 3, 4, 5],
          until: "2026-10-20",
          zone: "Europe/Paris",
        },
      ])
    })

    it("is added once for two quick presses", async () => {
      onNewEvent("2026-10-16")
      const view = await repeats("day", 2)
      await saveTwice(view)
      isClosed()
      expect(linesShown()).toEqual(["10-16 Chess", "10-17 Chess"])
    })

    it("starts to repeat once for two quick presses, without a question", async () => {
      saveEvents({ rows: [DENTIST], marks: [] })
      mockParams.mockReturnValue({ uid: DENTIST.uid })
      const view = await repeats("week", 2)
      const ask = jest.mocked(ActionSheetIOS.showActionSheetWithOptions)
      ask.mockClear()
      await saveTwice(view)
      isClosed()
      expect(question.isAsked(view)).toBe(false)
      if (os === "ios") expect(ask).not.toHaveBeenCalled()
      expect(linesShown()).toEqual(["10-27 Dentist", "11-03 Dentist"])
    })

    it("starts to repeat without a question, and keeps what is on its day", async () => {
      saveEvents({ rows: [{ ...DENTIST, exam: "forced" }], marks: [] })
      const [dentist] = readContent().events
      addTask(DENTIST.uid, "Card")
      mockParams.mockReturnValue({ uid: DENTIST.uid })
      const view = await repeats("week", 3)
      await save(view)
      isClosed()
      expect(question.isAsked(view)).toBe(false)
      expect(linesShown()).toEqual([
        "10-27 Dentist Card",
        "11-03 Dentist",
        "11-10 Dentist",
      ])
      expect(readContent().events).toEqual([
        {
          ...dentist,
          partOf: null,
          repeat: expect.objectContaining({ until: "2026-11-10" }) as object,
        },
      ])
    })
  })

  describe("a rule that changes", () => {
    it("asks which dates, never this one alone, and gives the pick back on Cancel", async () => {
      onSeries("2026-10-29")
      const before = dump(database)
      const view = await repeats("day", 3)
      await save(view)
      question.asks(view, "Change “Basketball”?")
      expect(question.offers(view)).toEqual(["following", "all"])
      await question.answer(view, "cancel")
      expect(question.isAsked(view)).toBe(false)
      isOpen()
      says(view, "Every day")
      expect(dump(database)).toEqual(before)
    })

    it("can be saved again after Cancel, and after a failure", async () => {
      onSeries("2026-10-29")
      const view = await repeats("day", 3)
      await save(view)
      await question.answer(view, "cancel")
      await questionTakesAnswers()
      await save(view)
      await withoutRoom(() => question.answer(view, "following"))
      isOpen()
      expect(messageOf(view)).toHaveTextContent(NOT_WRITTEN)
      expect(linesShown()).toEqual(THURSDAYS)

      await questionTakesAnswers()
      await save(view)
      await question.answer(view, "following")
      isClosed()
      expect(linesShown()).toHaveLength(5)
    })

    it("changes the following ones", async () => {
      onSeries("2026-10-29")
      const view = await repeats("day", 3)
      await save(view)
      await question.answer(view, "following")
      isClosed()
      expect(linesShown()).toEqual([
        ...THURSDAYS.slice(0, 3),
        "10-30 Basketball",
        "10-31 Basketball",
      ])
    })

    it("changes all of them, from the first one to the last one of the form", async () => {
      onSeries("2026-10-22")
      const view = await repeats("day", 2)
      await save(view)
      await question.answer(view, "all")
      isClosed()
      expect(linesShown()).toEqual(
        [15, 16, 17, 18, 19, 20, 21, 22, 23].map(
          (day) => `10-${day} Basketball`,
        ),
      )
    })

    it("asks to confirm on the first date, where there is one answer", async () => {
      onSeries("2026-10-15")
      const view = await repeats("day", 3)
      await save(view)
      question.asks(view, "Change all events?")
      expect(question.offers(view)).toEqual([])
      await question.answer(view)
      isClosed()
      expect(linesShown()).toEqual([
        "10-15 Basketball",
        "10-16 Basketball",
        "10-17 Basketball",
      ])
    })

    it("is saved together with the title that was typed", async () => {
      onSeries("2026-10-29")
      const view = await repeats("day", 2)
      await fireEvent.changeText(
        view.getByTestId("personal-event-title-input"),
        "Handball",
      )
      await save(view)
      await question.answer(view, "following")
      expect(linesShown()).toEqual([
        "10-15 Basketball",
        "10-22 Basketball",
        "10-29 Handball",
        "10-30 Handball",
      ])
    })

    it("counts the times on the dates that are there when it is written", async () => {
      onSeries("2026-10-29")
      const view = await openForm()
      await pickEnd(view, "times")
      await typeTimes(view, 4)
      await apply(view)
      await save(view)
      // Another device removes a date under the question.
      await receive([BASKET], hidden("11-05"))
      await question.answer(view, "following")
      isOpen()
      if (os === "android")
        question.asks(view, "These events changed in the meantime.")
      await question.answer(view, "following")
      isClosed()
      expect(linesShown()).toEqual([
        ...THURSDAYS.slice(0, 3),
        // Four times from the 29th, without the 5th.
        ...THURSDAYS.slice(4, 7),
      ])
    })
  })

  describe("Never", () => {
    const stop = async (day: string) => {
      onDate(day)
      const view = await openForm()
      await pick(view, "never")
      await save(view)
      return view
    }

    it("says which dates it deletes, and takes no answer at once", async () => {
      onSeries("2026-10-29")
      const before = dump(database)
      const view = await stop("2026-10-29")
      question.asks(
        view,
        "Delete the following dates?",
        "Nov 5 to Dec 17, 2026",
        "7 events",
      )
      expect(question.offers(view)).toEqual([])
      await question.answerAtOnce(view)
      expect(question.isAsked(view)).toBe(true)
      expect(dump(database)).toEqual(before)
      await question.answer(view)
      isClosed()
      expect(linesShown()).toEqual(THURSDAYS.slice(0, 3))
    })

    it("says that the dates with a change stay", async () => {
      saveEvents(WEEKLY_SERIES)
      const view = await stop("2026-10-15")
      question.asks(view, "Dates you changed or that have tasks will stay.")
      await question.answer(view)
      expect(linesShown()).toEqual([
        "10-15 Basketball",
        "10-23 Basketball",
        "10-27 Dentist",
      ])
    })

    it("asks in French", async () => {
      await i18n.changeLanguage("fr")
      saveEvents(WEEKLY_SERIES)
      const view = await stop("2026-10-15")
      question.asks(
        view,
        "Supprimer les dates suivantes ?",
        "Du 29 oct. au 17 déc. 2026",
        "7 événements",
        "Les dates que vous avez modifiées ou qui ont des tâches resteront.",
      )
    })

    it("asks again, with the new number, when the dates changed", async () => {
      onSeries("2026-10-29")
      const view = await stop("2026-10-29")
      await receive([BASKET], hidden("12-17"))
      await question.answer(view)
      isOpen()
      question.asks(view, "Nov 5 to Dec 10, 2026", "6 events")
      expect(linesShown()).toEqual(THURSDAYS.slice(0, 9))
      await question.answer(view)
      isClosed()
      expect(linesShown()).toEqual(THURSDAYS.slice(0, 3))
    })

    it("asks nothing on the last date, where nothing goes", async () => {
      onSeries("2026-12-17")
      const view = await stop("2026-12-17")
      if (question.isAsked(view)) throw new Error("A question about no date")
      isClosed()
      expect(linesShown()).toEqual(THURSDAYS)
      // That date is an event of its own now, and its series ends before it.
      const ends = readContent().events.map(({ time, repeat }) => ({
        day: new Date(time.startsAt).toISOString().slice(0, 10),
        until: repeat && "until" in repeat ? repeat.until : null,
      }))
      expect(ends).toHaveLength(2)
      expect(ends).toEqual(
        expect.arrayContaining([
          { day: "2026-10-15", until: "2026-12-16" },
          { day: "2026-12-17", until: null },
        ]) as unknown[],
      )
    })
  })

  describe("a date that went away", () => {
    it.each([
      [
        "comes back with its series",
        { rows: [BASKET], marks: [] },
        /This event has changed\. Open it again/u,
      ],
      [
        "stays away, and its series comes back",
        { rows: [BASKET], marks: WITHOUT_THE_29TH },
        /no longer exists, but other dates/u,
      ],
    ])(
      "with its series, and could not be added again: says that it %s",
      async (_, { rows, marks }, message) => {
        onSeries("2026-10-29")
        const view = await repeats("day", 3)
        await receive([])
        await tooLong()
        expect(messageOf(view)).toHaveTextContent(/Save it to add it again/u)
        await withoutRoom(() => save(view))
        isOpen()
        expect(messageOf(view)).toHaveTextContent(NOT_WRITTEN)
        await receive(rows, marks)
        await tooLong()
        expect(messageOf(view)).toHaveTextContent(message)
        // Gone once more: the old failure does not come back with it.
        await receive([])
        await tooLong()
        expect(messageOf(view)).toHaveTextContent(/Save it to add it again/u)
      },
    )

    it("with its series: is added again with the rule of the form", async () => {
      onSeries("2026-10-29")
      const view = await repeats("day", 3)
      await receive([])
      await tooLong()
      await save(view)
      isClosed()
      expect(question.isAsked(view)).toBe(false)
      expect(linesShown()).toEqual(
        [29, 30, 31].map((day) => `10-${day} Basketball`),
      )
    })

    it("alone: is added again alone, next to its series", async () => {
      onSeries("2026-10-29")
      const view = await repeats("day", 3)
      await receive([BASKET], WITHOUT_THE_29TH)
      await tooLong()
      await save(view)
      isClosed()
      expect(linesShown()).toEqual(THURSDAYS)
      const [basket, added, ...others] = readContent().events
      expect(others).toEqual([])
      expect([basket, added].map((event) => event?.repeat)).toEqual(
        expect.arrayContaining([
          undefined,
          expect.objectContaining({ until: "2026-12-17" }),
        ]) as unknown[],
      )
    })

    it("alone: is added with a new rule, picked since", async () => {
      onSeries("2026-10-29")
      const view = await openForm()
      await receive([BASKET], WITHOUT_THE_29TH)
      await tooLong()
      await pick(view, "day")
      await pickEnd(view, "times")
      await typeTimes(view, 2)
      await apply(view)
      await save(view)
      isClosed()
      expect(linesShown()).toEqual([
        ...THURSDAYS.slice(0, 3),
        "10-30 Basketball",
        ...THURSDAYS.slice(3),
      ])
    })

    it.each<[string, Parameters<typeof saveEvents>[0]]>([
      ["it and its series", { rows: [BASKET], marks: [] }],
      ["its series only", { rows: [BASKET], marks: WITHOUT_THE_29TH }],
    ])(
      "with its series: writes nothing when the phone has %s again",
      async (_, stored) => {
        onSeries("2026-10-29")
        const view = await repeats("day", 3)
        await receive([])
        await tooLong()
        // The screens hear of it a moment later.
        const tell = holdChanges()
        saveEvents(stored)
        const before = dump(database)
        await save(view)
        isOpen()
        expect(dump(database)).toEqual(before)
        says(view, "Every day")
        expect(messageOf(view)).toHaveTextContent(
          /This event no longer exists/u,
        )
        tell()
      },
    )

    it("is not saved nor closed before the form knows whether it is gone", async () => {
      onSeries("2026-10-29")
      const view = await openForm()
      await receive([BASKET], WITHOUT_THE_29TH)
      const before = dump(database)
      await save(view)
      isOpen()
      expect(messageOf(view)).toHaveTextContent(NOT_SAVED)
      expect(dump(database)).toEqual(before)
    })
  })

  it("closes without a question when nothing was changed", async () => {
    onSeries("2026-10-29")
    const before = dump(database)
    const view = await openForm()
    await pick(view, "day")
    await pick(view, "week")
    await save(view)
    isClosed()
    expect(question.isAsked(view)).toBe(false)
    expect(dump(database)).toEqual(before)
  })

  it("does not save an end before the start, and says so aloud", async () => {
    const announce = jest.mocked(AccessibilityInfo.announceForAccessibility)
    onNewEvent("2026-10-16")
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "date")
    await apply(view)
    // Both calendars give a day of January 2030.
    const picker = "personal-event-start-picker"
    if (os === "ios") await fireEvent.press(view.getByTestId(picker))
    else {
      await fireEvent.press(view.getByTestId(`${picker}-date`))
      const calendar = { includeHiddenElements: true }
      await fireEvent.press(view.getByRole("adjustable", calendar))
    }
    announce.mockClear()
    await save(view)
    isOpen()
    expect(announce.mock.calls).toEqual([["The end must be after the start."]])
    expect(readContent().events).toEqual([])
  })

  it("changes and stops a series while the switch is closed", async () => {
    turnSwitch(false)
    onSeries("2026-10-29")
    const changed = await repeats("day", 3)
    await save(changed)
    await question.answer(changed, "following")
    expect(linesShown()).toHaveLength(5)
    await changed.unmount()

    onSeries("2026-10-29")
    const stopped = await openForm()
    await pick(stopped, "never")
    await save(stopped)
    await question.answer(stopped)
    expect(closeSheet).toHaveBeenCalledTimes(2)
    expect(linesShown()).toEqual(THURSDAYS.slice(0, 3))
  })
})
