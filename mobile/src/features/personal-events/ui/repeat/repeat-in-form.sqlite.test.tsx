/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent } from "@testing-library/react-native"
import { AccessibilityInfo, Alert, Keyboard } from "react-native"

import { SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { remove, setString, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { closeSheet } from "@/test-support/form-sheet"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import {
  messageOf,
  openForm,
  receive,
  repeatOn,
  tooLong,
  turnSwitch,
  WITHOUT_THE_29TH,
} from "@/test-support/repeat-form"
import { insertPersonalEvent, saveEvents } from "@/test-support/task-database"
import {
  BASKET,
  ON_FRIDAY,
  otherRule,
  WEEKLY_SERIES,
} from "@/test-support/weekly-series"

// "Répéter" on the real form, with a real database.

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

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})

const onNewEvent = (prefillDay = "2030-10-17") =>
  mockParams.mockReturnValue({ prefillDay })
const onDate = (day: string) =>
  mockParams.mockReturnValue({ uid: BASKET.uid, day })

beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
  // The days of the tests are those of Paris, wherever the phone is.
  setString(SETTINGS_KEYS.timezone, "Europe/Paris")
  onNewEvent()
})

const LINE = "personal-event-repeat"

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)

  const { optionId, openChoices, pick, cancel, says } = repeatOn(os)

  describe("the switch", () => {
    it.each<[string, () => void]>([
      ["closed", () => turnSwitch(false)],
      ["unknown", () => remove(STORAGE_KEYS.clientConfiguration)],
      ["for a later version", () => turnSwitch(true, "4.1.0")],
    ])("%s: no line without a rule, and one with it", async (_, turn) => {
      turn()
      const created = await openForm()
      expect(created.queryByTestId(LINE)).toBeNull()
      await created.unmount()

      insertPersonalEvent("pers-1")
      mockParams.mockReturnValue({ uid: "pers-1" })
      const single = await openForm()
      expect(single.queryByTestId(LINE)).toBeNull()
      await single.unmount()

      saveEvents(WEEKLY_SERIES)
      onDate("2026-10-29")
      const view = await openForm()
      says(view, "Every Thursday")
      // The line stays under the finger once "Never" is picked.
      await pick(view, "never")
      says(view, "Never")
      await pick(view, "week")
      says(view, "Every Thursday")
    })

    it("keeps the line of a form that is open when it closes", async () => {
      const view = await openForm()
      says(view, "Never")
      await act(async () => turnSwitch(false))
      expect(view.getByTestId(LINE)).toBeOnTheScreen()
    })

    it.each(["choice", "end"])(
      "opens no list by itself when the line is back: %s",
      async (list) => {
        turnSwitch(false)
        saveEvents({ rows: [BASKET, ON_FRIDAY], marks: [] })
        mockParams.mockReturnValue({ uid: ON_FRIDAY.uid, day: "2026-10-22" })
        const view = await openForm()
        await fireEvent.press(
          view.getByTestId(list === "end" ? `${LINE}-end` : LINE),
        )
        // The series stops before this date, on another device.
        const repeat = otherRule({ until: "2026-10-15" })
        await receive([{ ...BASKET, repeat }, ON_FRIDAY])
        expect(view.queryByTestId(LINE)).toBeNull()
        await act(async () => turnSwitch(true))
        says(view, "Never")
        if (os === "android")
          expect(view.queryByTestId(optionId("week"))).toBeNull()
        await pick(view, "week")
        expect(view.queryByTestId(`${LINE}-end-choices-times`)).toBeNull()
      },
    )

    it("adds the line to a form that is open when it opens", async () => {
      turnSwitch(false)
      const view = await openForm()
      expect(view.queryByTestId(LINE)).toBeNull()
      await act(async () => turnSwitch(true))
      says(view, "Never")
    })
  })

  // 17 October 2030 is a Thursday.
  it.each([
    ["never", "Never"],
    ["day", "Every day"],
    ["workdays", "Monday to Friday"],
    ["week", "Every Thursday"],
    ["twoWeeks", "Every 2 weeks on Thursday"],
    ["month", "Every month on the 17th"],
    ["year", "Every year on October 17"],
  ])("takes two taps for %s", async (value, line) => {
    const view = await openForm()
    await pick(view, value)
    says(view, line)
    expect(view.queryByTestId(optionId("day"))).toBeNull()
  })

  it("closes the keyboard", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss")
    await pick(await openForm(), "week")
    expect(dismiss).toHaveBeenCalledTimes(1)
    dismiss.mockRestore()
  })

  it("says the choices with their second text", async () => {
    const view = await openForm()
    await openChoices(view)
    expect(view.getByTestId(optionId("week"))).toHaveTextContent(
      "Every weekThursday",
    )
    expect(view.getByTestId(optionId("month"))).toHaveTextContent(
      "Every monthon the 17th",
    )
  })

  it("is in French too", async () => {
    await i18n.changeLanguage("fr")
    try {
      const view = await openForm()
      says(view, "Jamais")
      await openChoices(view)
      expect(view.getByTestId(optionId("week"))).toHaveTextContent(
        "Toutes les semainesjeudi",
      )
      await fireEvent.press(view.getByTestId(optionId("week")))
      says(view, "Tous les jeudis")
    } finally {
      await i18n.changeLanguage("en")
    }
  })

  it("says under the line that some months are skipped", async () => {
    onNewEvent("2030-10-31")
    const view = await openForm()
    const skipped = "Months without a 31st are skipped."
    expect(view.queryByText(skipped)).toBeNull()
    await pick(view, "month")
    expect(view.getByText(skipped)).toBeOnTheScreen()
    await pick(view, "week")
    expect(view.queryByText(skipped)).toBeNull()
  })

  it.each([
    ["2026-10-29", "The following dates will be deleted."],
    [
      "2026-10-15",
      "The following dates will be deleted, except the ones you changed or that have tasks.",
    ],
  ])("says what goes with Never on %s", async (day, sentence) => {
    saveEvents(WEEKLY_SERIES)
    onDate(day)
    const view = await openForm()
    expect(view.queryByText(sentence)).toBeNull()
    await pick(view, "never")
    expect(view.getByText(sentence)).toBeOnTheScreen()
  })

  it.each<[string, string[], number]>([
    ["asks before a pick is lost", ["week"], 1],
    ["closes at once when the pick is as before", ["week", "never"], 0],
  ])("%s", async (_, values, questions) => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
    const view = await openForm()
    for (const value of values) await pick(view, value)
    await cancel(view)
    expect(alert).toHaveBeenCalledTimes(questions)
    expect(closeSheet).toHaveBeenCalledTimes(1 - questions)
    alert.mockRestore()
  })

  it("names the day of the zone on screen, and a series keeps the one of its own", async () => {
    // Thursday evening in Paris is already Friday there.
    setString(SETTINGS_KEYS.timezone, "Pacific/Kiritimati")
    saveEvents({ rows: [BASKET], marks: [] })
    onDate("2026-10-29")
    const view = await openForm()
    says(view, "Every Thursday")
    await receive([])
    await tooLong()
    says(view, "Every Friday")
  })

  describe("when the date goes away", () => {
    beforeEach(() => {
      saveEvents({ rows: [BASKET], marks: [] })
      onDate("2026-10-29")
    })
    it("alone: closes its choices, and nothing is picked", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
      const view = await openForm()
      await pick(view, "twoWeeks")
      await openChoices(view)
      await receive([BASKET], WITHOUT_THE_29TH)
      // It can still come back.
      says(view, "Every 2 weeks on Thursday")
      await tooLong()
      expect(messageOf(view)).toHaveTextContent(
        /This event no longer exists, but other dates are still there\. Save it to add it again\./u,
      )
      expect(view.queryByTestId(optionId("day"))).toBeNull()
      says(view, "Never")
      // A picked "Never" would say what it deletes.
      expect(view.queryByText(/will be deleted/u)).toBeNull()

      // The rest of the series goes too: still the form of a new event.
      await receive([])
      says(view, "Never")
      await pick(view, "week")
      says(view, "Every Thursday")
      await pick(view, "never")
      // Only the repetition was changed: nothing is lost.
      await cancel(view)
      expect(alert).not.toHaveBeenCalled()
      expect(closeSheet).toHaveBeenCalledTimes(1)
      alert.mockRestore()
    })

    it("alone: keeps no line when the switch is closed", async () => {
      turnSwitch(false)
      const view = await openForm()
      says(view, "Every Thursday")
      await receive([BASKET], WITHOUT_THE_29TH)
      await tooLong()
      expect(view.queryByTestId(LINE)).toBeNull()
    })

    it("with its series: keeps the repetition", async () => {
      const view = await openForm()
      await pick(view, "twoWeeks")
      await receive([])
      await tooLong()
      expect(messageOf(view)).toHaveTextContent(
        /This event no longer exists\. Save it to add it again\./u,
      )
      says(view, "Every 2 weeks on Thursday")
    })

    it("and comes back in time: keeps what was picked", async () => {
      const view = await openForm()
      await pick(view, "twoWeeks")
      await receive([BASKET], WITHOUT_THE_29TH)
      await receive([BASKET])
      await tooLong()
      expect(view.queryByTestId("personal-event-form-error")).toBeNull()
      says(view, "Every 2 weeks on Thursday")
    })
  })
})

describe("on an iPhone", () => {
  usePlatform("ios")

  it("tells the screen reader what changed under the line, not what was there", async () => {
    const announce = jest.mocked(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    )
    onNewEvent("2030-10-31")
    const view = await openForm()
    expect(announce).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId(LINE))
    await fireEvent.press(view.getByTestId(`${LINE}-month`))
    expect(announce.mock.calls.map(([text]) => text)).toEqual([
      "Months without a 31st are skipped.",
    ])
  })

  it("says it again when it comes back to what was there", async () => {
    const monthly = otherRule({
      from: "2026-10-31",
      unit: "month",
      until: null,
    })
    const startsAt = "2026-10-31T17:30:00.000Z"
    const endsAt = "2026-10-31T19:00:00.000Z"
    saveEvents({
      rows: [{ ...BASKET, startsAt, endsAt, repeat: monthly }],
      marks: [],
    })
    onDate("2026-10-31")
    const announce = jest.mocked(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    )
    const { pick } = repeatOn("ios")
    const view = await openForm()
    // "Loading event…"
    announce.mockClear()
    await pick(view, "week")
    expect(announce).not.toHaveBeenCalled()
    await pick(view, "month")
    expect(announce.mock.calls.map(([text]) => text)).toEqual([
      "Months without a 31st are skipped.",
    ])
  })
})
