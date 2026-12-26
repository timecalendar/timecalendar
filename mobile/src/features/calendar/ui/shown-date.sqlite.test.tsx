/** @jest-environment ./jest/node-environment.js */

import { recordError } from "@react-native-firebase/crashlytics"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import type {
  EventFormValues,
  SeriesEdit,
} from "@timecalendar/client-core/events"
import { router } from "expo-router"
import { Share } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { calendarEvents, db } from "@/db"
import { EventDetailsScreen } from "@/features/calendar/ui/event-details-screen"
import { addTask, readTasks } from "@/features/event-checklists/data"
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
  rename,
  requestOn,
} from "@/test-support/series-requests"
import {
  classRow,
  insertCalendars,
  saveEvents,
} from "@/test-support/task-database"
import { BASKET, DENTIST, otherRule } from "@/test-support/weekly-series"

import { GONE_AFTER_MS } from "./use-shown-event"

// The details stay on the date that they show, on the real database, while another device
// changes its series.

const mockParams = jest.fn((): object => ({}))
let mockIsOnTop = true
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react")
  const router = {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
    canGoBack: jest.fn(() => true),
  }
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => mockParams(),
    useFocusEffect: (effect: () => undefined | (() => void)) =>
      useEffect(() => (mockIsOnTop ? effect() : undefined), [effect]),
    Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  }
})
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

const share = jest.spyOn(Share, "share")
let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-10-14T08:00:00Z"),
    doNotFake: ["queueMicrotask", "nextTick"],
  })
  jest.clearAllMocks()
  share.mockResolvedValue({
    action: "sharedAction",
    activityType: undefined,
  })
  mockIsOnTop = true
  mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-29" })
  clearAppDatabase(database)
  saveEvents({ rows: [BASKET], marks: [] })
})
afterEach(() => jest.useRealTimers())

/** "Never": the dates that follow are deleted. */
const stopHere = (opened: EventFormValues): SeriesEdit => ({
  do: "change",
  form: { opened, saved: opened },
  repeat: null,
})

const open = async () => {
  await render(<EventDetailsScreen />, { wrapper: GestureHandlerRootView })
  await waitFor(() => screen.getByTestId("event-details-hero"))
}
/** An edit from another device. The screen reads its rows again after it. */
const elsewhere = async (...edit: Parameters<typeof editDates>) => {
  await act(async () => {
    expect(editDates(...edit).status).toBe("saved")
    jest.advanceTimersByTime(0)
  })
}
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms))
const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("menuitem", { name }))
}
const hero = () => screen.getByTestId("event-details-hero")
const shows = (day: string) => expect(hero()).toHaveTextContent(new RegExp(day))

it("never shows another date in the place of its own, and closes", async () => {
  await open()
  shows("October 29")
  await elsewhere("10-15", stopHere, "following")
  expect(linesShown()).toEqual(["10-15 Basketball"])
  shows("October 29")

  const before = dump(database)
  await fireEvent.press(screen.getByTestId("checklist-add"))
  await press("Delete Event")
  await press("Share")
  await press("Mark as exam")
  await fireEvent.press(screen.getByRole("button", { name: "Edit this event" }))
  expect(dump(database)).toEqual(before)
  expect(share).not.toHaveBeenCalled()
  expect(router.push).not.toHaveBeenCalled()
  expect(screen.queryByTestId("event-details-error")).toBeNull()
  expect(recordError).not.toHaveBeenCalled()

  await pass(GONE_AFTER_MS - 1)
  expect(router.back).not.toHaveBeenCalled()
  await pass(1)
  expect(router.back).toHaveBeenCalledTimes(1)
  expect(screen.queryByText("This event is no longer available.")).toBeNull()
  expect(dump(database)).toEqual(before)
  expect(recordError).not.toHaveBeenCalled()
})

it("opens the calendar when there is no page to go back to", async () => {
  jest.mocked(router.canGoBack).mockReturnValueOnce(false)
  await open()
  await elsewhere("10-29", deletion, "this")
  await pass(GONE_AFTER_MS)
  expect(router.back).not.toHaveBeenCalled()
  expect(router.replace).toHaveBeenCalledWith("/")
})

it("waits until the page over it is closed", async () => {
  await open()
  mockIsOnTop = false
  await elsewhere("10-29", deletion, "this")
  await pass(GONE_AFTER_MS)
  expect(router.back).not.toHaveBeenCalled()
})

it("closes with a task that is being typed, and saves it nowhere else", async () => {
  editDates("10-29", rename, "this")
  const own = requestOn("10-29", deletion).open
  addTask(own.event, "Shoes")
  await open()
  const field = screen.getByTestId(/^checklist-input-/u)
  await fireEvent(field, "focus")
  await fireEvent.changeText(field, "Shoes and water")
  await elsewhere("10-29", deletion, "this")
  await screen.unmount()
  expect(linesShown().join()).not.toContain("water")
  expect(recordError).not.toHaveBeenCalled()
})

it("follows its date when the hours of the series change", async () => {
  await open()
  await elsewhere("10-15", rename, "all")
  shows("October 29")
  expect(hero()).toHaveTextContent(/Handball/)
  await elsewhere("10-29", moveBy(1), "this")
  shows("October 30")
  await elsewhere("10-15", stopHere, "following")
  await pass(GONE_AFTER_MS)
  // A date that the student changed stays when its series stops.
  shows("October 30")
  expect(router.back).not.toHaveBeenCalled()
})

it("goes back to the date of the series when its own event goes", async () => {
  editDates("10-29", rename, "this")
  await open()
  expect(hero()).toHaveTextContent(/Handball/)
  await act(async () => {
    saveEvents({ rows: [BASKET], marks: [] })
    jest.advanceTimersByTime(0)
  })
  expect(hero()).toHaveTextContent(/Basketball/)
  shows("October 29")
  await pass(GONE_AFTER_MS)
  expect(router.back).not.toHaveBeenCalled()
})

it("never shows a class that takes the id of its event", async () => {
  mockParams.mockReturnValue({ uid: DENTIST.uid })
  saveEvents({ rows: [DENTIST], marks: [] })
  insertCalendars("cal-1")
  await open()
  await act(async () => {
    saveEvents({ rows: [], marks: [] })
    const start = "2026-10-28T08:00:00.000Z"
    const end = "2026-10-28T10:00:00.000Z"
    db.insert(calendarEvents)
      .values(classRow({ uid: DENTIST.uid, start, end }))
      .run()
    jest.advanceTimersByTime(0)
  })
  expect(screen.queryByTestId("event-details-hero")).toBeNull()
  screen.getByText("This event is no longer available.")
})

const PRACTICE = {
  ...BASKET,
  uid: "practice",
  startsAt: "2026-10-22T16:30:00.000Z",
  endsAt: "2026-10-22T18:00:00.000Z",
}

it.each([
  ["Shoes", { title: "Shoes" }],
  // A task alone made an event of that date.
  ["Basketball", {}],
])(
  "goes to the event that has its day once it repeats, %s",
  async (title, texts) => {
    const once = { ...PRACTICE, repeat: null }
    mockParams.mockReturnValue({ uid: PRACTICE.uid })
    saveEvents({ rows: [once], marks: [] })
    await open()
    shows("October 22")
    await act(async () => {
      const partOf = JSON.stringify({ event: PRACTICE.uid, day: "2026-10-22" })
      saveEvents({
        rows: [
          { ...BASKET, uid: PRACTICE.uid },
          { ...once, ...texts, uid: "own", partOf },
        ],
        marks: [],
      })
      jest.advanceTimersByTime(0)
    })
    shows("October 22")
    expect(hero()).toHaveTextContent(new RegExp(title))
    await fireEvent.press(screen.getByTestId("checklist-add"))
    await act(async () => jest.advanceTimersByTime(0))
    expect(readTasks().tasks.map(({ item }) => item.eventUid)).toEqual(["own"])
    await pass(GONE_AFTER_MS)
    expect(router.back).not.toHaveBeenCalled()
  },
)

it("stays on its day of 25 hours when it repeats later on that day", async () => {
  const at = (startsAt: string, endsAt: string) => ({
    ...PRACTICE,
    startsAt,
    endsAt,
  })
  const midnight = at("2026-10-24T22:00:00.000Z", "2026-10-24T23:00:00.000Z")
  const late = at("2026-10-18T21:30:00.000Z", "2026-10-18T21:45:00.000Z")
  mockParams.mockReturnValue({ uid: PRACTICE.uid })
  saveEvents({ rows: [{ ...midnight, repeat: null }], marks: [] })
  await open()
  shows("October 25")
  await act(async () => {
    const repeat = otherRule({ from: "2026-10-18" })
    saveEvents({ rows: [{ ...late, repeat }], marks: [] })
    jest.advanceTimersByTime(0)
  })
  shows("October 25")
  await pass(GONE_AFTER_MS)
  expect(router.back).not.toHaveBeenCalled()
})

it("stays on its day when the event starts to repeat", async () => {
  mockParams.mockReturnValue({ uid: DENTIST.uid })
  saveEvents({ rows: [DENTIST], marks: [] })
  await open()
  shows("October 27")
  const repeat = otherRule({ from: "2026-10-27", until: null })
  await act(async () => {
    saveEvents({ rows: [{ ...DENTIST, repeat }], marks: [] })
    jest.advanceTimersByTime(0)
  })
  expect(screen.getByTestId("event-details-repeat")).toBeOnTheScreen()
  shows("October 27")
  await elsewhere("10-27", deletion, "this")
  shows("October 27")
  await pass(GONE_AFTER_MS)
  expect(router.back).toHaveBeenCalledTimes(1)
})
