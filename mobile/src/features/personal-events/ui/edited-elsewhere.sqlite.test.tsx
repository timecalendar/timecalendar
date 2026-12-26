/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import type {
  EventFormValues,
  SeriesAnswer,
  SeriesEdit,
} from "@timecalendar/client-core/events"
import { router } from "expo-router"
import { ActionSheetIOS, Alert } from "react-native"

import { db, personalEvents, writeSyncOperations } from "@/db"
import { addTask } from "@/features/event-checklists/data"
import { ofSeenDate } from "@/features/personal-events/data"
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
  moveHours,
  rename,
  requestOn,
  stopHere,
} from "@/test-support/series-requests"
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

  const elsewhere = (...edit: Parameters<typeof editDates>) =>
    act(async () => {
      expect(editDates(...edit).status).toBe("saved")
      await screensToFollow()
    })
  /** Every Tuesday and Thursday from there: no date can change its day alone. */
  const twiceAWeek = (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: opened },
    repeat: {
      every: 1,
      unit: "week",
      weekdays: [2, 4],
      until: "2026-12-17",
    },
  })

  it("says it too when another device gave its series other days", async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    const { view, save } = await open()
    sheet.mockClear()
    await elsewhere("10-15", twiceAWeek, "all")
    await act(async () => {
      fireEvent.press(view.getByTestId("personal-event-start-picker"))
    })
    expect(view.getByText(footer)).toBeOnTheScreen()
    await save()
    expect(sheet).not.toHaveBeenCalled()
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it("is saved with what its form shows, once all of them have other hours", async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    const { type, save } = await open()
    await type("Match")
    await elsewhere("10-15", moveHours(2), "all")
    await save()
    await answer(0)
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(requestOn("10-29", deletion).shownAt).toEqual(
      new Date(BASKET.startsAt.replace("10-15T16", "10-29T17")),
    )
    expect(linesShown()).toContain("10-29 Match")
    expect(linesShown()).toContain("10-22 Basketball")
    expect(requestOn("10-22", deletion).shownAt).toEqual(
      new Date("2026-10-22T18:30:00.000Z"),
    )
  })

  it("is saved on the event that its first task made of it", async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    const { type, save } = await open()
    await type("Match")
    await act(async () => {
      const zone = "Europe/Paris"
      addTask({ ...ofSeenDate(requestOn("10-29", deletion)), zone }, "Shoes")
      await screensToFollow()
    })
    await save()
    await answer(0)
    expect(router.back).toHaveBeenCalledTimes(1)
    const lines = linesShown().filter((line) => line.startsWith("10-29"))
    expect(lines).toEqual(["10-29 Match Shoes"])
  })

  // Case 1 and the cut: nothing but a name says that the new part has the same date.
  it.each<[string, SeriesAnswer, (opened: EventFormValues) => SeriesEdit]>([
    ["cut its series before it", "following", rename],
    ["stopped its series before it", "following", stopHere],
  ])(
    "writes nothing once another device %s, and keeps what is typed",
    async (_, picked, editOf) => {
      saveEvents({ rows: [BASKET], marks: [] })
      const { view, type, save } = await open()
      await type("Match")
      sheet.mockClear()
      await elsewhere("10-22", editOf, picked)
      const before = dump(database)
      // As many times as the student presses: no second event beside the real one.
      await save()
      await save()
      await act(async () => {
        fireEvent.press(view.getByTestId("personal-event-delete"))
      })
      expect(dump(database)).toEqual(before)
      expect(sheet).not.toHaveBeenCalled()
      expect(router.back).not.toHaveBeenCalled()
      expect(view.getByTestId("personal-event-title-input")).toHaveProp(
        "value",
        "Match",
      )
    },
  )

  // Added again as a new event, it would be there twice.
  it.each<[string, string, Parameters<typeof editDates>]>([
    ["its series was cut", "2026-10-29", ["10-22", rename, "following"]],
    ["it alone is left", "2026-10-15", ["10-15", stopHere, "following"]],
  ])("says that nothing was saved when %s", async (_, day, edit) => {
    mockParams.mockReturnValue({ uid: BASKET.uid, day })
    saveEvents({ rows: [BASKET], marks: [] })
    const { view, type, save } = await open()
    await type("Match")
    await elsewhere(...edit)
    expect(view.queryByTestId("personal-event-form-error")).toBeNull()
    const before = dump(database)
    await save()
    expect(dump(database)).toEqual(before)
    expect(router.back).not.toHaveBeenCalled()
    expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
      "This event changed in the meantime. Your change was not saved.",
    )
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
