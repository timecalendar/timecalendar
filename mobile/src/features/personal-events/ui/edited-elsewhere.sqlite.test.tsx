/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import type {
  EventFormValues,
  SeriesAnswer,
  SeriesEdit,
} from "@timecalendar/client-core/events"
import { ActionSheetIOS, Alert } from "react-native"

import { db, personalEvents, writeSyncOperations } from "@/db"
import { addTask } from "@/features/event-checklists/data"
import type { PersonalEventRow, StoredEvents } from "@/features/personal-events"
import { GONE_AFTER_MS, ofSeenDate } from "@/features/personal-events/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { closeSheet } from "@/test-support/form-sheet"
import {
  holdChanges,
  type NodeExpoDatabase,
} from "@/test-support/node-expo-sqlite"
import { questionTakesAnswers } from "@/test-support/question"
import {
  deletion,
  editDates,
  linesShown,
  moveHours,
  rename,
  requestOn,
  stopHere,
  ZONE,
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
  otherRule,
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
  expect(closeSheet).toHaveBeenCalled()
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
  expect(closeSheet).not.toHaveBeenCalled()
  expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
    "Could not save the event.",
  )
  expect(view.getByTestId("personal-event-title-input")).toHaveProp(
    "value",
    "Dentist, bring the x-ray",
  )
})

it("does not delete an event that went to another day before the form shows it", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
  const { view } = await open()
  const time = {
    startsAt: "2026-12-19T10:00:00.000Z",
    endsAt: "2026-12-19T11:00:00.000Z",
  }
  // The form is not drawn again yet.
  const tellScreens = holdChanges()
  await act(async () => {
    writeSyncOperations([
      { do: "put", kind: "personalEvent", record: "pers-1", fields: { time } },
    ])
  })
  await act(async () => {
    fireEvent.press(view.getByTestId("personal-event-delete"))
  })
  await act(async () => {
    tellScreens()
    await screensToFollow()
  })
  expect(row()).toMatchObject(time)
  expect(closeSheet).not.toHaveBeenCalled()
  expect(view.getByTestId("personal-event-form-error")).toBeOnTheScreen()
  alert.mockRestore()
})

describe("a date of a series", () => {
  const sheet = jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation(() => {})
  /** The answers of the last question: this one, the following ones, all, none. */
  const answer = async (index: number) => {
    await questionTakesAnswers()
    await act(async () => sheet.mock.lastCall?.[1](index))
  }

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
    expect(closeSheet).not.toHaveBeenCalled()
    expect(view.getByTestId("personal-event-title-input")).toHaveProp(
      "value",
      "Match",
    )
    expect(view.queryByTestId("personal-event-form-error")).toBeNull()

    // A second press on "Cancel" is not one on Save, which is under it.
    sheet.mockClear()
    await save()
    expect(sheet).not.toHaveBeenCalled()
    await questionTakesAnswers()
    await save()
    await answer(0)
    expect(closeSheet).toHaveBeenCalledTimes(1)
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
    expect(closeSheet).toHaveBeenCalledTimes(1)
  })

  const elsewhere = (...edit: Parameters<typeof editDates>) =>
    act(async () => {
      expect(editDates(...edit).status).toBe("saved")
      await screensToFollow()
    })
  /** Every Tuesday and Thursday from there: no date can change its day alone. */
  const twiceAWeek = (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: opened, zone: ZONE },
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
    expect(closeSheet).toHaveBeenCalledTimes(1)
  })

  it("keeps the hours of now with a new title, once all of them have other hours", async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    const { type, save } = await open()
    await type("Match")
    await elsewhere("10-15", moveHours(2), "all")
    await save()
    await answer(0)
    expect(closeSheet).toHaveBeenCalledTimes(1)
    expect(requestOn("10-29", deletion).shownAt).toEqual(
      new Date(BASKET.startsAt.replace("10-15T16", "10-29T19")),
    )
    expect(linesShown()).toContain("10-29 Match")
    expect(linesShown()).toContain("10-22 Basketball")
    expect(requestOn("10-22", deletion).shownAt).toEqual(
      new Date("2026-10-22T18:30:00.000Z"),
    )
  })

  /** A date that is missing for that long never comes back by itself. */
  const tooLong = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, GONE_AFTER_MS + 50))
    })
  const receive = (rows: PersonalEventRow[], marks: StoredEvents["marks"]) =>
    act(async () => {
      saveEvents({ rows, marks })
      await screensToFollow()
    })
  const HIDDEN = [
    { date: { event: BASKET.uid, day: "2026-10-29" }, hidden: true },
  ]
  const CHANGED = "This event has changed. Open it again to continue."
  const GONE =
    "This event no longer exists, but other dates are still there. Save it to add it again."
  const NOT_SAVED =
    "This event changed in the meantime. Your change was not saved."

  it("is saved on the event that a task of the student here made of it", async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    const { view, type, save } = await open()
    await type("Match")
    await act(async () => {
      addTask(
        { ...ofSeenDate(requestOn("10-29", deletion)), zone: ZONE },
        "Shoes",
      )
      await screensToFollow()
    })
    await tooLong()
    expect(view.queryByTestId("personal-event-form-error")).toBeNull()
    await save()
    await answer(0)
    expect(closeSheet).toHaveBeenCalledTimes(1)
    const lines = linesShown().filter((line) => line.startsWith("10-29"))
    expect(lines).toEqual(["10-29 Match Shoes"])
  })

  it.each([
    ["at once", async () => {}],
    ["later", tooLong],
  ])(
    "writes nothing on all of them when its date came back at another hour, answered %s",
    async (_, wait) => {
      saveEvents({ rows: [BASKET], marks: [] })
      const { view, type, save } = await open()
      await type("Match")
      sheet.mockClear()
      await save()
      expect(sheet).toHaveBeenCalledTimes(1)
      await elsewhere("10-15", moveHours(24), "all")
      await elsewhere("10-16", moveHours(-23), "all")
      const before = dump(database)
      expect(linesShown()[2]).toBe("10-29 Basketball")
      await wait()
      await answer(2)
      expect(dump(database)).toEqual(before)
      expect(closeSheet).not.toHaveBeenCalled()
      expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
        NOT_SAVED,
      )
      expect(view.getByTestId("personal-event-title-input")).toHaveProp(
        "value",
        "Match",
      )
    },
  )

  describe("that was missing for too long", () => {
    beforeEach(() => saveEvents({ rows: [BASKET], marks: [] }))

    it.each<[string, Parameters<typeof editDates>]>([
      ["was cut before it", ["10-22", rename, "following"]],
      ["got its first task there", ["10-29", () => ({ do: "own" }), "this"]],
    ])(
      "is never saved again, also when all is as before: its series %s",
      async (_, edit) => {
        const { view, type, save } = await open()
        await type("Match")
        sheet.mockClear()
        await elsewhere(...edit)
        expect(view.queryByTestId("personal-event-form-error")).toBeNull()
        await tooLong()
        const says = () => view.getByTestId("personal-event-form-error")
        expect(says()).toHaveTextContent(CHANGED)
        await receive([BASKET], [])
        expect(says()).toHaveTextContent(CHANGED)
        const before = dump(database)
        await save()
        await act(async () => {
          fireEvent.press(view.getByTestId("personal-event-delete"))
        })
        expect(dump(database)).toEqual(before)
        expect(sheet).not.toHaveBeenCalled()
        expect(closeSheet).not.toHaveBeenCalled()
        expect(says()).toHaveTextContent(NOT_SAVED)
        expect(view.getByTestId("personal-event-title-input")).toHaveProp(
          "value",
          "Match",
        )
      },
    )

    it("says it in French too", async () => {
      await i18n.changeLanguage("fr")
      try {
        const { view } = await open()
        await elsewhere("10-22", rename, "following")
        await tooLong()
        expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
          "Cet événement a changé. Rouvrez-le pour continuer.",
        )
      } finally {
        await i18n.changeLanguage("en")
      }
    })

    it("is added again as a new event once nothing is left of it", async () => {
      const { view, type, save } = await open()
      await type("Match")
      await receive([BASKET], HIDDEN)
      await tooLong()
      expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
        GONE,
      )
      expect(view.queryByTestId("personal-event-delete")).toBeNull()
      sheet.mockClear()
      await save()
      expect(sheet).not.toHaveBeenCalled()
      expect(closeSheet).toHaveBeenCalledTimes(1)
      const lines = linesShown().filter((line) => line.startsWith("10-29"))
      expect(lines).toEqual(["10-29 Match"])
      const added = requestOn("10-29", deletion).event
      expect(added).not.toBe(BASKET.uid)
    })

    it("is not added before the form says that nothing is left", async () => {
      const { view, type, save } = await open()
      await type("Match")
      await elsewhere("10-22", rename, "following")
      await tooLong()
      const says = () => view.getByTestId("personal-event-form-error")
      expect(says()).toHaveTextContent(CHANGED)
      // The form is not drawn again yet.
      const tellScreens = holdChanges()
      saveEvents({ rows: [BASKET], marks: HIDDEN })
      const before = dump(database)
      await save()
      expect(dump(database)).toEqual(before)
      expect(closeSheet).not.toHaveBeenCalled()
      await act(async () => {
        tellScreens()
        await screensToFollow()
      })
      expect(says()).toHaveTextContent(GONE)
      await questionTakesAnswers()
      await save()
      expect(closeSheet).toHaveBeenCalledTimes(1)
      expect(linesShown()).toContain("10-29 Match")
    })

    it("counts the time while the app sleeps", async () => {
      const { view, type, save } = await open()
      await type("Match")
      await receive([BASKET], HIDDEN)
      const now = Date.now() + 1000
      const clock = jest.spyOn(Date, "now").mockImplementation(() => now)
      await receive([BASKET], [])
      clock.mockRestore()
      expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
        CHANGED,
      )
      const before = dump(database)
      await save()
      expect(dump(database)).toEqual(before)
      expect(closeSheet).not.toHaveBeenCalled()
    })

    it("is not added beside the one that came back, also a moment before", async () => {
      const { view, type, save } = await open()
      await type("Match")
      await receive([BASKET], HIDDEN)
      await tooLong()
      // The form still says that it is gone.
      const tellScreens = holdChanges()
      saveEvents({ rows: [BASKET], marks: [] })
      const before = dump(database)
      await save()
      expect(dump(database)).toEqual(before)
      expect(closeSheet).not.toHaveBeenCalled()
      await act(async () => {
        tellScreens()
        await screensToFollow()
      })
      await save()
      expect(dump(database)).toEqual(before)
      expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
        NOT_SAVED,
      )
    })
  })

  // It was made to repeat elsewhere, and its id is gone: its first part was deleted, or an
  // undo made the series again.
  describe("that showed once, of which its series alone is left", () => {
    const LONE: PersonalEventRow = {
      ...BASKET,
      uid: "lone",
      startsAt: BASKET.startsAt.replace("10-15T16", "10-29T17"),
      endsAt: BASKET.endsAt.replace("10-15T18", "10-29T19"),
      repeat: null,
    }
    const seriesFrom = (day: string, rule = {}): PersonalEventRow => ({
      ...BASKET,
      uid: "made-again",
      startsAt: BASKET.startsAt.replace("2026-10-15", day),
      endsAt: BASKET.endsAt.replace("2026-10-15", day),
      repeat: otherRule({ from: day, ...rule }),
      partOf: JSON.stringify({ event: LONE.uid, day }),
    })
    beforeEach(() => {
      mockParams.mockReturnValue({ uid: LONE.uid })
      saveEvents({ rows: [LONE], marks: [] })
    })

    it("is not added beside its date of that day", async () => {
      const { view, type, save } = await open()
      await type("Match")
      await receive([seriesFrom("2026-10-15")], [])
      await tooLong()
      const says = () => view.getByTestId("personal-event-form-error")
      expect(says()).toHaveTextContent(CHANGED)
      const before = dump(database)
      await save()
      expect(dump(database)).toEqual(before)
      expect(closeSheet).not.toHaveBeenCalled()
      expect(says()).toHaveTextContent(NOT_SAVED)
      expect(view.getByTestId("personal-event-title-input")).toHaveProp(
        "value",
        "Match",
      )
    })

    it("is added again when they are all on other days", async () => {
      const { view, type, save } = await open()
      await type("Match")
      await receive([seriesFrom("2026-10-22", { every: 2 })], [])
      await tooLong()
      expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
        GONE,
      )
      await save()
      expect(closeSheet).toHaveBeenCalledTimes(1)
      const lines = linesShown().filter((line) => line.startsWith("10-29"))
      expect(lines).toEqual(["10-29 Match"])
    })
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
      expect(closeSheet).not.toHaveBeenCalled()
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
    expect(closeSheet).not.toHaveBeenCalled()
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
    expect(closeSheet).not.toHaveBeenCalled()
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
    expect(closeSheet).toHaveBeenCalledTimes(1)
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
