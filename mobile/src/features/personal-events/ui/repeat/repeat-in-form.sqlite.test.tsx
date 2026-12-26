/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"
import { AccessibilityInfo, Alert, Keyboard } from "react-native"

import type { PersonalEventRow, StoredEvents } from "@/features/personal-events"
import { GONE_AFTER_MS } from "@/features/personal-events/data"
import PersonalEventFormScreen from "@/features/personal-events/ui/personal-event-form-screen"
import i18n from "@/i18n"
import { remove, setString, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { renderHeaderSide } from "@/test-support/header-actions"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import {
  insertPersonalEvent,
  saveEvents,
  screensToFollow,
} from "@/test-support/task-database"
import { BASKET, WEEKLY_SERIES } from "@/test-support/weekly-series"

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
  router: { back: jest.fn(), canDismiss: jest.fn(), dismiss: jest.fn() },
  useFocusEffect: jest.fn(),
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})

const turnSwitch = (offered: boolean, minimumVersion: string | null = null) =>
  setString(
    STORAGE_KEYS.clientConfiguration,
    JSON.stringify({
      sync: { enabled: true, minimumVersion: null },
      signIn: { offered: true, minimumVersion: null },
      newAccounts: { enabled: true },
      repeat: { offered, minimumVersion },
    }),
  )

const onNewEvent = (prefillDay = "2030-10-17") =>
  mockParams.mockReturnValue({ prefillDay })
const onDate = (day: string) =>
  mockParams.mockReturnValue({ uid: BASKET.uid, day })

beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
  onNewEvent()
})

const LINE = "personal-event-repeat"

async function open() {
  const view = await render(<PersonalEventFormScreen />)
  await waitFor(() => view.getByTestId("personal-event-title-input"))
  return view
}
type View = Awaited<ReturnType<typeof open>>

const receive = (rows: PersonalEventRow[], marks: StoredEvents["marks"]) =>
  act(async () => {
    saveEvents({ rows, marks })
    await screensToFollow()
  })
const tooLong = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, GONE_AFTER_MS + 50))
  })
const WITHOUT_THE_29TH = [
  { date: { event: BASKET.uid, day: "2026-10-29" }, hidden: true },
]

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)

  const optionId = (value: string) =>
    os === "ios" ? `${LINE}-${value}` : `${LINE}-choices-${value}`
  const openChoices = (view: View) => fireEvent.press(view.getByTestId(LINE))
  async function pick(view: View, value: string) {
    await openChoices(view)
    await fireEvent.press(view.getByTestId(optionId(value)))
  }
  /** The last thing of a test: on Android the bar takes the place of the form. */
  async function cancel(view: View) {
    if (os === "ios")
      return fireEvent.press(view.getByTestId("toolbar-button-xmark"))
    const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "left")
    return fireEvent.press(bar.getByTestId("personal-event-cancel"))
  }
  const says = (view: View, text: string) =>
    expect(view.getByTestId(LINE)).toHaveTextContent(new RegExp(text, "u"))

  describe("the switch", () => {
    it.each<[string, () => void]>([
      ["closed", () => turnSwitch(false)],
      ["unknown", () => remove(STORAGE_KEYS.clientConfiguration)],
      ["for a later version", () => turnSwitch(true, "4.1.0")],
    ])("%s: no line without a rule, and one with it", async (_, turn) => {
      turn()
      const created = await open()
      expect(created.queryByTestId(LINE)).toBeNull()
      await created.unmount()

      insertPersonalEvent("pers-1")
      mockParams.mockReturnValue({ uid: "pers-1" })
      const single = await open()
      expect(single.queryByTestId(LINE)).toBeNull()
      await single.unmount()

      saveEvents(WEEKLY_SERIES)
      onDate("2026-10-29")
      const view = await open()
      says(view, "Every Thursday")
      // The line stays under the finger once "Never" is picked.
      await pick(view, "never")
      says(view, "Never")
      await pick(view, "week")
      says(view, "Every Thursday")
    })

    it("keeps the line of a form that is open when it closes", async () => {
      const view = await open()
      says(view, "Never")
      await act(async () => turnSwitch(false))
      expect(view.getByTestId(LINE)).toBeOnTheScreen()
    })

    it("adds the line to a form that is open when it opens", async () => {
      turnSwitch(false)
      const view = await open()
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
    const view = await open()
    await pick(view, value)
    says(view, line)
    expect(view.queryByTestId(optionId("day"))).toBeNull()
  })

  it("closes the keyboard", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss")
    await pick(await open(), "week")
    expect(dismiss).toHaveBeenCalledTimes(1)
    dismiss.mockRestore()
  })

  it("says the choices with their second text", async () => {
    const view = await open()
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
      const view = await open()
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
    const view = await open()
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
    const view = await open()
    expect(view.queryByText(sentence)).toBeNull()
    await pick(view, "never")
    expect(view.getByText(sentence)).toBeOnTheScreen()
  })

  it.each<[string, string[], number]>([
    ["asks before a pick is lost", ["week"], 1],
    ["closes at once when the pick is as before", ["week", "never"], 0],
  ])("%s", async (_, values, questions) => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
    const view = await open()
    for (const value of values) await pick(view, value)
    await cancel(view)
    expect(alert).toHaveBeenCalledTimes(questions)
    expect(router.back).toHaveBeenCalledTimes(1 - questions)
    alert.mockRestore()
  })

  describe("when the date goes away", () => {
    beforeEach(() => {
      saveEvents({ rows: [BASKET], marks: [] })
      onDate("2026-10-29")
    })
    const message = (view: View) =>
      view.getByTestId("personal-event-form-error")

    it("alone: closes its choices, and nothing is picked", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
      const view = await open()
      await pick(view, "twoWeeks")
      await openChoices(view)
      await receive([BASKET], WITHOUT_THE_29TH)
      // It can still come back.
      says(view, "Every 2 weeks on Thursday")
      await tooLong()
      expect(message(view)).toHaveTextContent(
        /This event no longer exists, but other dates are still there\. Save it to add it again\./u,
      )
      expect(view.queryByTestId(optionId("day"))).toBeNull()
      says(view, "Never")
      // A picked "Never" would say what it deletes.
      expect(view.queryByText(/will be deleted/u)).toBeNull()

      // The rest of the series goes too: still the form of a new event.
      await receive([], [])
      says(view, "Never")
      await pick(view, "week")
      says(view, "Every Thursday")
      await pick(view, "never")
      // Only the repetition was changed: nothing is lost.
      await cancel(view)
      expect(alert).not.toHaveBeenCalled()
      expect(router.back).toHaveBeenCalledTimes(1)
      alert.mockRestore()
    })

    it("alone: keeps no line when the switch is closed", async () => {
      turnSwitch(false)
      const view = await open()
      says(view, "Every Thursday")
      await receive([BASKET], WITHOUT_THE_29TH)
      await tooLong()
      expect(view.queryByTestId(LINE)).toBeNull()
    })

    it("with its series: keeps the repetition", async () => {
      const view = await open()
      await pick(view, "twoWeeks")
      await receive([], [])
      await tooLong()
      expect(message(view)).toHaveTextContent(
        /This event no longer exists\. Save it to add it again\./u,
      )
      says(view, "Every 2 weeks on Thursday")
    })

    it("and comes back in time: keeps what was picked", async () => {
      const view = await open()
      await pick(view, "twoWeeks")
      await receive([BASKET], WITHOUT_THE_29TH)
      await receive([BASKET], [])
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
    const view = await open()
    expect(announce).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId(LINE))
    await fireEvent.press(view.getByTestId(`${LINE}-month`))
    expect(announce.mock.calls.map(([text]) => text)).toEqual([
      "Months without a 31st are skipped.",
    ])
  })
})
