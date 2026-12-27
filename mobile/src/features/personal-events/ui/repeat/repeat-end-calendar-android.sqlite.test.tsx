/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent } from "@testing-library/react-native"
import { runInThisContext } from "node:vm"

import i18n from "@/i18n"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { closeSheet } from "@/test-support/form-sheet"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import {
  type FormView,
  openForm,
  repeatOn,
  turnSwitch,
} from "@/test-support/repeat-form"
import { readContent } from "@/test-support/series-content"

// "À une date" on Android, from the form to the database, through the real code of
// @expo/ui: only its native views are replaced. The native dialog speaks UTC days, and an
// end is a day without a zone, so it must be the day picked wherever the phone is. A test
// process has one zone, and each group sets its own, as android-date-dialog.test.tsx does.

jest.mock("expo", () => {
  const React = jest.requireActual<typeof import("react")>("react")
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native")
  const expo = jest.requireActual<typeof import("expo")>("expo")
  return {
    ...expo,
    requireNativeModule: (name: string) =>
      name === "ExpoUI"
        ? { getMaterialColors: () => ({}) }
        : expo.requireNativeModule<object>(name),
    requireNativeView: (_module: string, name: string) =>
      function NativeView(props: object) {
        return React.createElement(View, { ...props, testID: name })
      },
  }
})
// The tests of this project resolve files as an iPhone does.
jest.mock("@expo/ui/community/datetime-picker", () => {
  const { dirname, join } =
    jest.requireActual<typeof import("node:path")>("node:path")
  const picker = require.resolve("@expo/ui/community/datetime-picker")
  return jest.requireActual<object>(
    join(dirname(picker), "DateTimePicker.android.js"),
  )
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
jest.mock("expo-router", () => ({
  // A Thursday.
  useLocalSearchParams: () => ({
    prefillDay: "2029-10-18",
    prefillTitle: "Chess",
  }),
  router: { back: jest.fn() },
  useFocusEffect: jest.fn(),
  useNavigation: jest.requireActual("@/test-support/form-sheet")
    .mockUseNavigation,
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const env = runInThisContext("process.env") as NodeJS.ProcessEnv
const zoneOfProcess = env["TZ"]
function setZone(zone: string | undefined) {
  if (zone === undefined) delete env["TZ"]
  else env["TZ"] = zone
}

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  turnSwitch(true)
})

type NativeDialog = {
  initialDate: number
  selectableDates: { start: number; end: number | null }
  onDateSelected: (event: { nativeEvent: { date: number } }) => void
  onDismissRequest: () => void
}
const DIALOG = "DatePickerDialogView"
const dialogOf = (view: FormView) =>
  view.getByTestId(DIALOG).props as NativeDialog
const utcDay = (day: string) => Date.parse(`${day}T00:00:00.000Z`)
/** What the native code reads of an earliest day: the day of the phone at that moment. */
const dayOfPhone = (time: number) => {
  const date = new Date(time)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
}

describe.each([
  "Europe/Paris",
  "Pacific/Pago_Pago",
  "America/St_Johns",
  "Pacific/Kiritimati",
])("on an Android phone in %s", (zone) => {
  usePlatform("android")
  beforeAll(() => setZone(zone))
  afterAll(() => setZone(zoneOfProcess))
  const { pick, pickEnd, openEnd, apply, endId, endSays, save } =
    repeatOn("android")

  const openCalendar = async () => {
    const view = await openForm()
    await pick(view, "week")
    await pickEnd(view, "date")
    await fireEvent.press(view.getByTestId(endId("day")))
    return view
  }
  const confirm = (view: FormView, day: string) =>
    act(async () =>
      dialogOf(view).onDateSelected({ nativeEvent: { date: utcDay(day) } }),
    )

  it("is in that zone", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)
  })

  it("opens on the end proposed, and not before the start", async () => {
    const view = await openCalendar()
    const { initialDate, selectableDates } = dialogOf(view)
    expect(new Date(initialDate).toISOString()).toBe("2030-01-18T00:00:00.000Z")
    expect(dayOfPhone(selectableDates.start)).toEqual([2029, 10, 18])
    expect(selectableDates.end).toBeNull()
  })

  it.each([
    ["2029-10-18", "Thu, Oct 18, 2029"],
    ["2029-10-28", "Sun, Oct 28, 2029"], // the clocks of Paris go back
    ["2029-12-31", "Mon, Dec 31, 2029"],
    ["2030-03-10", "Sun, Mar 10, 2030"], // the clocks of St John's go forward
    ["2030-03-31", "Sun, Mar 31, 2030"], // the clocks of Paris go forward
  ])("ends on %s when that day is picked", async (day, words) => {
    const view = await openCalendar()
    await confirm(view, day)
    expect(view.queryByTestId(DIALOG)).toBeNull()
    expect(view.getByTestId(endId("day"))).toHaveTextContent(words)

    // It opens again on that day, not on the one before or after.
    await fireEvent.press(view.getByTestId(endId("day")))
    expect(dialogOf(view).initialDate).toBe(utcDay(day))
    await confirm(view, day)

    await apply(view)
    endSays(view, words)
    await save(view)
    expect(closeSheet).toHaveBeenCalledTimes(1)
    expect(readContent().events.map(({ repeat }) => repeat)).toEqual([
      expect.objectContaining({ from: "2029-10-18", until: day }),
    ])
  })

  it("keeps the end when the calendar closes without a day", async () => {
    const view = await openCalendar()
    await confirm(view, "2030-02-07")
    await fireEvent.press(view.getByTestId(endId("day")))
    await act(async () => dialogOf(view).onDismissRequest())
    expect(view.queryByTestId(DIALOG)).toBeNull()
    await apply(view)
    endSays(view, "Thu, Feb 7, 2030")
    await openEnd(view)
    expect(view.getByTestId(endId("day"))).toHaveTextContent("Thu, Feb 7, 2030")
  })
})
