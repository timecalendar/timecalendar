/** @jest-environment ./jest/node-environment.js */

import { recordError } from "@react-native-firebase/crashlytics"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import type { EventFormValues } from "@timecalendar/client-core/events"
import { router } from "expo-router"
import { Share } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { calendarEvents, db } from "@/db"
import { EventDetailsScreen } from "@/features/calendar/ui/event-details-screen"
import { addTask, readTasks } from "@/features/event-checklists/data"
import { ofSeenDate } from "@/features/personal-events/data"
import { tellMoved } from "@/features/personal-events/edits/moved-dates"
import { runEdit } from "@/features/personal-events/edits/run-edit"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  holdChanges,
  type NodeExpoDatabase,
} from "@/test-support/node-expo-sqlite"
import {
  cutOnThe22nd,
  deletion,
  editDates,
  giveBackTheOthers,
  linesShown,
  moveBy,
  rename,
  requestOn,
  stopHere,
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

/** "Never" with other hours, in the same form. */
const stopAt = (hours: number) => (opened: EventFormValues) => {
  const move = (time: Date) => new Date(time.getTime() + hours * 3_600_000)
  const { startsAt, endsAt } = opened
  const saved = { ...opened, startsAt: move(startsAt), endsAt: move(endsAt) }
  return { do: "change", form: { opened, saved }, repeat: null } as const
}

describe.each(["10-15", "10-29"])("once it repeats no more, on %s", (day) => {
  const text = `October ${day.slice(3)}`
  beforeEach(() =>
    mockParams.mockReturnValue({ uid: BASKET.uid, day: `2026-${day}` }),
  )

  it("shows it when the student did it here, with other hours", async () => {
    await open()
    const request = requestOn(day, stopAt(1))
    const tellScreens = holdChanges()
    await act(async () => {
      const outcome = await runEdit(request, "Europe/Paris", {
        confirmDeletion: async () => true,
        askWhich: async () => "following",
        onMoved: (shown) => tellMoved(ofSeenDate(request), ofSeenDate(shown)),
      })
      expect(outcome).toBe("saved")
    })
    // The screen still has the rows of before.
    shows(text)
    await act(async () => {
      tellScreens()
      jest.advanceTimersByTime(0)
    })
    shows(text)
    expect(hero()).toHaveTextContent(/19:30/)
    await pass(GONE_AFTER_MS)
    expect(router.back).not.toHaveBeenCalled()
  })
})

it("never goes to another date once its part stops and the first series goes on", async () => {
  cutOnThe22nd()
  const { event: part } = requestOn("10-29", deletion).open
  mockParams.mockReturnValue({ uid: part, day: "2026-10-29" })
  await open()
  expect(hero()).toHaveTextContent(/Handball/)
  await act(async () => {
    giveBackTheOthers()
    jest.advanceTimersByTime(0)
  })
  shows("October 29")
  expect(hero()).toHaveTextContent(/Basketball/)
  await fireEvent.press(screen.getByTestId("checklist-add"))
  await act(async () => jest.advanceTimersByTime(0))
  const [task] = readTasks().tasks
  expect(task?.item.eventUid).toBe(requestOn("10-29", deletion).open.event)
  expect(linesShown()).toContain("10-22 Handball")
  await pass(GONE_AFTER_MS)
  expect(router.back).not.toHaveBeenCalled()
})

it("takes no class while it waits for the event that the student's edit made", async () => {
  // "Never" on the first date: the event keeps its id, and has no day.
  mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-15" })
  insertCalendars("cal-1")
  await open()
  const request = requestOn("10-15", stopHere)
  const tellScreens = holdChanges()
  await act(async () => {
    await runEdit(request, "Europe/Paris", {
      confirmDeletion: async () => true,
      askWhich: async () => "following",
      onMoved: (shown) => tellMoved(ofSeenDate(request), ofSeenDate(shown)),
    })
  })
  expect(linesShown()).toEqual(["10-15 Basketball"])
  const start = "2026-10-28T08:00:00.000Z"
  const end = "2026-10-28T10:00:00.000Z"
  await act(async () => {
    saveEvents({ rows: [], marks: [] })
    db.insert(calendarEvents)
      .values(classRow({ uid: BASKET.uid, start, end }))
      .run()
    tellScreens()
    jest.advanceTimersByTime(0)
  })
  shows("October 15")
  await fireEvent.press(screen.getByTestId("checklist-add"))
  expect(readTasks().tasks).toEqual([])
})

describe("once it repeats no more elsewhere", () => {
  const { startsAt, endsAt } = BASKET
  // 18:30 in Paris is the next day in Auckland.
  const repeat = otherRule({ from: "2026-10-16", zone: "Pacific/Auckland" })
  beforeEach(() => {
    mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-16" })
    saveEvents({ rows: [{ ...BASKET, repeat }], marks: [] })
  })
  const stop = (hours: { startsAt: string; endsAt: string }) =>
    act(async () => {
      saveEvents({ rows: [{ ...BASKET, ...hours, repeat: null }], marks: [] })
      jest.advanceTimersByTime(0)
    })

  it("stays, also when the clock of its rule is on another day", async () => {
    await open()
    shows("October 15")
    await stop({ startsAt, endsAt })
    expect(screen.queryByTestId("event-details-repeat")).toBeNull()
    shows("October 15")
    await fireEvent.press(screen.getByTestId("checklist-add"))
    await act(async () => jest.advanceTimersByTime(0))
    expect(readTasks().tasks).toHaveLength(1)
    await pass(GONE_AFTER_MS)
    expect(router.back).not.toHaveBeenCalled()
  })

  it("closes when its hours changed too: nobody can say that it is that date", async () => {
    await open()
    await stop({ startsAt: "2026-10-15T17:30:00.000Z", endsAt })
    await fireEvent.press(screen.getByTestId("checklist-add"))
    expect(readTasks().tasks).toEqual([])
    await pass(GONE_AFTER_MS)
    expect(router.back).toHaveBeenCalledTimes(1)
  })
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
          { ...PRACTICE, repeat: otherRule({ from: "2026-10-22" }) },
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
  const late = at("2026-10-25T22:30:00.000Z", "2026-10-25T22:45:00.000Z")
  mockParams.mockReturnValue({ uid: PRACTICE.uid })
  saveEvents({ rows: [{ ...midnight, repeat: null }], marks: [] })
  await open()
  shows("October 25")
  await act(async () => {
    const repeat = otherRule({ from: "2026-10-25" })
    saveEvents({ rows: [{ ...late, repeat }], marks: [] })
    jest.advanceTimersByTime(0)
  })
  shows("October 25")
  await pass(GONE_AFTER_MS)
  expect(router.back).not.toHaveBeenCalled()
})

it("closes when the event repeats from another day: that one has another name", async () => {
  mockParams.mockReturnValue({ uid: PRACTICE.uid })
  saveEvents({ rows: [{ ...PRACTICE, repeat: null }], marks: [] })
  await open()
  shows("October 22")
  await act(async () => {
    saveEvents({ rows: [{ ...BASKET, uid: PRACTICE.uid }], marks: [] })
    jest.advanceTimersByTime(0)
  })
  expect(linesShown()).toContain("10-22 Basketball")
  expect(screen.queryByTestId("event-details-hero")).toBeNull()
  screen.getByText("This event is no longer available.")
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
