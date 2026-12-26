/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"
import { ActionSheetIOS, Alert } from "react-native"

import { db, personalEvents, writeSyncOperations } from "@/db"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { deletion, editDates, linesShown } from "@/test-support/series-requests"
import {
  insertPersonalEvent,
  saveEvents,
  screensToFollow,
} from "@/test-support/task-database"
import {
  BASKET,
  DENTIST,
  ON_FRIDAY,
  WEEKLY_SERIES,
} from "@/test-support/weekly-series"

import PersonalEventFormScreen from "./personal-event-form-screen"

// Case 38, on the real form and a real database: an event is open when another
// device changes it.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
const mockParams = jest.fn((): object => ({ uid: "pers-1" }))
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

beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  mockParams.mockReturnValue({ uid: "pers-1" })
  insertPersonalEvent("pers-1")
})

const row = () => db.select().from(personalEvents).get()

async function open() {
  const view = await render(<PersonalEventFormScreen />)
  await waitFor(() => view.getByTestId("personal-event-title-input"))
  const type = (text: string) =>
    act(async () => {
      fireEvent.changeText(view.getByTestId("personal-event-title-input"), text)
    })
  const save = () =>
    act(async () => {
      fireEvent.press(view.getByTestId("toolbar-button-checkmark"))
    })
  return { view, type, save }
}

it("keeps what is typed, and saves only what the student changed", async () => {
  const { view, type, save } = await open()
  await type("Dentist, bring the x-ray")

  await act(async () => {
    writeSyncOperations([
      {
        do: "put",
        kind: "personalEvent",
        record: "pers-1",
        fields: {
          title: "Dentist moved",
          color: "#1E88E5",
          location: "12 rue des Lilas",
          exam: "forced",
          time: {
            startsAt: "2026-12-16T10:00:00.000Z",
            endsAt: "2026-12-16T11:00:00.000Z",
          },
        },
      },
    ])
  })
  expect(view.getByTestId("personal-event-title-input")).toHaveProp(
    "value",
    "Dentist, bring the x-ray",
  )

  await save()
  expect(router.back).toHaveBeenCalled()
  expect(row()).toMatchObject({
    title: "Dentist, bring the x-ray",
    color: "#1E88E5",
    location: "12 rue des Lilas",
    exam: "forced",
    startsAt: "2026-12-16T10:00:00.000Z",
    endsAt: "2026-12-16T11:00:00.000Z",
  })
})

it("does not bring back an event deleted meanwhile, and keeps what is typed", async () => {
  const { view, type, save } = await open()
  await type("Dentist, bring the x-ray")
  await act(async () => {
    writeSyncOperations([
      { do: "remove", kind: "personalEvent", record: "pers-1" },
    ])
  })
  await save()
  expect(row()).toBeUndefined()
  expect(router.back).not.toHaveBeenCalled()
  expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
    "Could not save the event.",
  )
  expect(view.getByTestId("personal-event-title-input")).toHaveProp(
    "value",
    "Dentist, bring the x-ray",
  )
})

it("does not delete an event that is on another day than the form", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
  const { view } = await open()
  const time = {
    startsAt: "2026-12-19T10:00:00.000Z",
    endsAt: "2026-12-19T11:00:00.000Z",
  }
  await act(async () => {
    writeSyncOperations([
      { do: "put", kind: "personalEvent", record: "pers-1", fields: { time } },
    ])
  })
  await act(async () => {
    fireEvent.press(view.getByTestId("personal-event-delete"))
  })
  expect(row()).toMatchObject(time)
  expect(router.back).not.toHaveBeenCalled()
  expect(view.getByTestId("personal-event-form-error")).toBeOnTheScreen()
  alert.mockRestore()
})

describe("a date of a series", () => {
  const sheet = jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation(() => {})
  /** The answers of the last question: this one, the following ones, all, none. */
  const answer = (index: number) =>
    act(async () => sheet.mock.lastCall?.[1](index))

  beforeEach(() => {
    clearAppDatabase(database)
    saveEvents(WEEKLY_SERIES)
    mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-29" })
  })
  const footer = "Your changes will apply to this event only."

  it("has its own hours, keeps what is typed when the question closes, and changes", async () => {
    const { view, type, save } = await open()
    expect(view.getByTestId("personal-event-start-cell")).toHaveTextContent(
      /2026-10-29T17:30/u,
    )
    expect(view.queryByText(footer)).toBeNull()
    await type("Match")
    const before = dump(database)
    await save()
    await answer(3)
    expect(dump(database)).toEqual(before)
    expect(router.back).not.toHaveBeenCalled()
    expect(view.getByTestId("personal-event-title-input")).toHaveProp(
      "value",
      "Match",
    )
    expect(view.queryByTestId("personal-event-form-error")).toBeNull()

    await save()
    await answer(0)
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(linesShown().filter((line) => line.includes("Match"))).toEqual([
      "10-29 Match",
    ])
  })

  it("closes once for two presses on Save, with one question", async () => {
    const { view, type } = await open()
    await type("Match")
    sheet.mockClear()
    const button = view.getByTestId("toolbar-button-checkmark")
    await act(async () => {
      fireEvent.press(button)
      fireEvent.press(button)
    })
    expect(sheet).toHaveBeenCalledTimes(1)
    await answer(0)
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it("says it too when another device made a new series from an earlier date", async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    const { view, save } = await open()
    sheet.mockClear()
    // Every Tuesday and Thursday from there: one of its dates cannot change its day alone.
    await act(async () => {
      const result = editDates(
        "10-22",
        (opened) => ({
          do: "change",
          form: { opened, saved: opened },
          repeat: {
            every: 1,
            unit: "week",
            weekdays: [2, 4],
            until: "2026-12-17",
          },
        }),
        "following",
      )
      expect(result.status).toBe("saved")
      await screensToFollow()
    })
    await act(async () => {
      fireEvent.press(view.getByTestId("personal-event-start-picker"))
    })
    expect(view.getByText(footer)).toBeOnTheScreen()
    await save()
    expect(sheet).not.toHaveBeenCalled()
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it("does not say it of a date that shows no more", async () => {
    mockParams.mockReturnValue({ uid: ON_FRIDAY.uid, day: "2026-10-22" })
    const { view, save } = await open()
    await act(async () => {
      editDates("10-23", deletion, "this")
      await screensToFollow()
    })
    await act(async () => {
      fireEvent.press(view.getByTestId("personal-event-start-picker"))
    })
    expect(view.queryByText(footer)).toBeNull()
    await save()
    expect(router.back).not.toHaveBeenCalled()
    expect(view.getByTestId("personal-event-form-error")).toBeOnTheScreen()
  })

  it("says when its new hours are for it alone, and then asks nothing", async () => {
    // It was moved before: the others do not follow it.
    mockParams.mockReturnValue({ uid: ON_FRIDAY.uid, day: "2026-10-22" })
    const { view, save } = await open()
    await act(async () => {
      fireEvent.press(view.getByTestId("personal-event-start-picker"))
    })
    expect(view.getByText(footer)).toBeOnTheScreen()
    await save()
    expect(sheet).not.toHaveBeenCalled()
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(db.select().from(personalEvents).all()).toEqual([
      BASKET,
      DENTIST,
      expect.objectContaining({
        uid: ON_FRIDAY.uid,
        startsAt: "2030-01-02T03:04:00.000Z",
      }),
    ])
  })
})
