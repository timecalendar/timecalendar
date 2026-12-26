/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"

import { calendarEvents, db } from "@/db"
import { saveTaskPositionsAtStart } from "@/features/event-checklists"
import { removeTask } from "@/features/event-checklists/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  deletion,
  editDates,
  linesShown,
  moveBy,
} from "@/test-support/series-requests"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  readTaskRows,
  saveEvents,
  screensToFollow,
} from "@/test-support/task-database"
import {
  BASKET,
  dateKey,
  DENTIST,
  otherRule,
} from "@/test-support/weekly-series"

import { QuickAddTaskScreen } from "./quick-add-task-screen"

// The sheet of a task on the real database, when another device removes what is picked.

const mockParams = jest.fn((): object => ({}))
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockParams(),
}))
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

const THURSDAY = `task-add-event-${dateKey(BASKET.uid, "2026-10-29")}`
const NEXT = `task-add-event-${dateKey(BASKET.uid, "2026-11-05")}`

let database: NodeExpoDatabase
beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-10-26T08:00:00Z"),
    doNotFake: ["queueMicrotask", "nextTick", "setTimeout", "setImmediate"],
  })
  jest.clearAllMocks()
  clearAppDatabase(database)
  insertCalendars("cal-1")
  saveEvents({ rows: [BASKET], marks: [] })
  insertOldTask("lost-1", "gone", 1, "Shoes")
  saveTaskPositionsAtStart()
  mockParams.mockReturnValue({ task: "lost-1" })
})
afterEach(() => jest.useRealTimers())

async function open() {
  const view = await render(<QuickAddTaskScreen />)
  await waitFor(() => view.getByTestId(THURSDAY))
  const input = () => view.getByTestId("task-add-content-input")
  return {
    view,
    pick: (testID: string) => fireEvent.press(view.getByTestId(testID)),
    type: (text: string) => fireEvent.changeText(input(), text),
    save: () =>
      act(async () => {
        void fireEvent.press(view.getByTestId("toolbar-button-checkmark"))
        await screensToFollow()
      }),
    keeps: (text: string) => {
      expect(router.back).not.toHaveBeenCalled()
      expect(input()).toHaveProp("value", text)
      expect(view.getByTestId("task-add-error")).toBeOnTheScreen()
    },
  }
}
const elsewhere = (change: () => void) =>
  act(async () => {
    change()
    await screensToFollow()
  })

it("keeps the text when the date that was picked is deleted", async () => {
  const { view, pick, type, save, keeps } = await open()
  await pick(THURSDAY)
  await type("Shoes and water")
  await elsewhere(() => editDates("10-29", deletion, "this"))
  expect(view.queryByTestId(THURSDAY)).toBeNull()
  // No other date is picked in its place.
  expect(view.getByTestId(NEXT)).not.toBeSelected()
  const before = dump(database)
  await save()
  keeps("Shoes and water")
  expect(dump(database)).toEqual(before)

  await pick(NEXT)
  await save()
  expect(router.back).toHaveBeenCalledTimes(1)
  expect(linesShown()).toContain("11-05 Basketball Shoes and water")
})

describe("the row of the date that was picked", () => {
  /** The rows that are ticked: one at most. */
  const ticked = (view: Awaited<ReturnType<typeof open>>["view"]) =>
    view
      .getAllByTestId(/^task-add-event-/u)
      .filter((row) => row.props.accessibilityState?.selected)
      .map((row) => String(row.props.testID))

  it("follows the date to another day, twice", async () => {
    const { view, pick, type, save } = await open()
    await pick(THURSDAY)
    await type("Water bottle")
    for (const day of ["10-29", "10-30"]) {
      await elsewhere(() => editDates(day, moveBy(1), "this"))
      expect(ticked(view)).toHaveLength(1)
    }
    const [row] = ticked(view)
    expect(row).not.toBe(THURSDAY)
    expect(view.getByTestId(row!)).toHaveTextContent(/Basketball/)
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toContain("10-31 Basketball Water bottle")
  })

  it("stays when the date only gets a task", async () => {
    const { view, pick, type, save } = await open()
    await pick(THURSDAY)
    await type("Water bottle")
    await elsewhere(() => editDates("10-29", () => ({ do: "own" }), "this"))
    expect(view.queryByTestId(THURSDAY)).toBeNull()
    expect(ticked(view)).toHaveLength(1)
    await save()
    expect(linesShown()).toContain("10-29 Basketball Water bottle")
  })

  it("stays on its day when the event starts to repeat", async () => {
    await elsewhere(() => saveEvents({ rows: [BASKET, DENTIST], marks: [] }))
    const { view, pick, save } = await open()
    await pick(`task-add-event-${DENTIST.uid}`)
    const repeat = otherRule({ from: "2026-10-27" })
    await elsewhere(() =>
      saveEvents({ rows: [BASKET, { ...DENTIST, repeat }], marks: [] }),
    )
    const row = `task-add-event-${dateKey(DENTIST.uid, "2026-10-27")}`
    expect(ticked(view)).toEqual([row])
    await save()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown()).toContain("10-27 Dentist Shoes")
  })
})

it("keeps the text when the class that was picked is gone", async () => {
  db.insert(calendarEvents)
    .values(
      classRow({
        uid: "C-1",
        start: "2026-10-28T08:00:00.000Z",
        end: "2026-10-28T10:00:00.000Z",
      }),
    )
    .run()
  const { view, pick, save, keeps, type } = await open()
  await waitFor(() => view.getByTestId("task-add-event-C-1"))
  await pick("task-add-event-C-1")
  await type("Shoes and water")
  await elsewhere(() => db.delete(calendarEvents).run())
  await save()
  keeps("Shoes and water")
  expect(readTaskRows().get("lost-1")).toMatchObject({ content: "Shoes" })
})

it("does not say that it worked when the task itself is gone", async () => {
  const { view, pick, type } = await open()
  await pick(THURSDAY)
  await type("Shoes and water")
  const button = view.getByTestId("toolbar-button-checkmark")
  await act(async () => {
    // Pressed before the sheet is drawn again.
    removeTask("lost-1")
    void fireEvent.press(button)
    await screensToFollow()
  })
  expect(router.back).not.toHaveBeenCalled()
  expect(readTaskRows().size).toBe(0)
  expect(linesShown()).toHaveLength(10)
  expect(view.getByTestId("task-add-content-input")).toHaveProp(
    "value",
    "Shoes and water",
  )
})
