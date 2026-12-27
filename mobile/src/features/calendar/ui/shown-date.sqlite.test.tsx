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
import { ActionSheetIOS, Alert, Share } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { calendarEvents, checklistItems, db } from "@/db"
import { EventDetailsScreen } from "@/features/calendar/ui/event-details-screen"
import { addTask, readTasks } from "@/features/event-checklists/data"
import {
  GONE_AFTER_MS,
  ofSeenDate,
  type PersonalEventRow,
  tellMoved,
} from "@/features/personal-events/data"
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
import { questionTakesAnswers } from "@/test-support/question"
import {
  cutOnThe22nd,
  deletion,
  editDates,
  giveBackTheOthers,
  linesShown,
  moveBy,
  moveHours,
  rename,
  requestOn,
  stopHere,
} from "@/test-support/series-requests"
import {
  classRow,
  insertCalendars,
  saveEvents,
} from "@/test-support/task-database"
import {
  BASKET,
  DENTIST,
  ON_FRIDAY,
  otherRule,
} from "@/test-support/weekly-series"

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
const alert = jest.spyOn(Alert, "alert")
const CHANGED = "This event has changed. Open it again to continue."
const NOT_SAVED =
  "This event changed in the meantime. Your change was not saved."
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
  alert.mockImplementation(() => {})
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
/** The rows that another device sends, whatever they are. */
const receive = (...rows: PersonalEventRow[]) =>
  act(async () => {
    saveEvents({ rows, marks: [] })
    jest.advanceTimersByTime(0)
  })
const staysOpen = async () => {
  await pass(GONE_AFTER_MS)
  expect(router.back).not.toHaveBeenCalled()
  expect(alert).not.toHaveBeenCalled()
}
/** After half a second, with this sentence or without a word. */
const closes = async (sentence?: string) => {
  expect(router.back).not.toHaveBeenCalled()
  await pass(GONE_AFTER_MS)
  expect(router.back).toHaveBeenCalledTimes(1)
  expect(alert.mock.calls).toEqual(sentence === undefined ? [] : [[sentence]])
}
/** Its new task goes to that date, and to no other one. */
const takesTask = async (day: string) => {
  await fireEvent.press(screen.getByTestId("checklist-add"))
  await pass(0)
  const [task, ...others] = readTasks().tasks
  expect(others).toEqual([])
  expect(task?.item.eventUid).toBe(requestOn(day, deletion).event)
}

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
  expect(alert).not.toHaveBeenCalled()
  expect(screen.queryByText("This event is no longer available.")).toBeNull()
  expect(dump(database)).toEqual(before)
  expect(recordError).not.toHaveBeenCalled()
})

/** "Never" with other hours, in the same form. */
const stopAt = (hours: number) => (opened: EventFormValues) => {
  const move = (time: Date) => new Date(time.getTime() + hours * 3_600_000)
  const { startsAt, endsAt } = opened
  const saved = { ...opened, startsAt: move(startsAt), endsAt: move(endsAt) }
  return {
    do: "change",
    form: { opened, saved, zone: "Europe/Paris" },
    repeat: null,
  } as const
}

describe.each(["10-15", "10-29"])("once it repeats no more, on %s", (day) => {
  const text = `October ${day.slice(3)}`
  beforeEach(() =>
    mockParams.mockReturnValue({ uid: BASKET.uid, day: `2026-${day}` }),
  )

  it.each([
    ["the same hours", 0, /18:30/],
    ["other hours", 1, /19:30/],
  ])("shows it when the student did it here, with %s", async (_, hours, at) => {
    await open()
    const request = requestOn(day, stopAt(hours))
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
    expect(hero()).toHaveTextContent(at)
    expect(screen.queryByTestId("event-details-repeat")).toBeNull()
    await staysOpen()
    await takesTask(day)
  })
})

it("closes once its part stops and the first series has its day again", async () => {
  cutOnThe22nd()
  const { event: part } = requestOn("10-29", deletion)
  mockParams.mockReturnValue({ uid: part, day: "2026-10-29" })
  await open()
  expect(hero()).toHaveTextContent(/Handball/)
  await act(async () => {
    giveBackTheOthers()
    jest.advanceTimersByTime(0)
  })
  // Only its name is the same: it can be opened again.
  expect(linesShown()).toContain("10-29 Basketball")
  expect(hero()).toHaveTextContent(/Handball/)
  await fireEvent.press(screen.getByTestId("checklist-add"))
  expect(readTasks().tasks).toEqual([])
  await closes(CHANGED)
})

describe("while another device changes it", () => {
  it("stays at the new hours of all of them, and at the old ones after the undo", async () => {
    await open()
    await elsewhere("10-15", moveHours(2), "all")
    shows("October 29")
    expect(hero()).toHaveTextContent(/20:30/)
    await elsewhere("10-15", moveHours(-2), "all")
    expect(hero()).toHaveTextContent(/18:30/)
    await staysOpen()
    await takesTask("10-29")
  })

  it("is deleted by the question that was open when it has new hours", async () => {
    const sheet = jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation(() => {})
    await open()
    await press("Delete Event")
    await elsewhere("10-15", moveHours(2), "all")
    await questionTakesAnswers()
    await act(async () => sheet.mock.lastCall?.[1](0))
    expect(sheet).toHaveBeenCalledTimes(1)
    const lines = linesShown().join()
    expect(lines).not.toContain("10-29")
    expect(lines).toContain("10-22 Basketball,11-05 Basketball")
    sheet.mockRestore()
  })

  it.each([0, GONE_AFTER_MS])(
    "deletes nothing when its date left and came back at another hour, after %d ms",
    async (ms) => {
      const sheet = jest
        .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
        .mockImplementation(() => {})
      const dismiss = jest
        .spyOn(ActionSheetIOS, "dismissActionSheet")
        .mockImplementation(() => {})
      await open()
      await press("Delete Event")
      await elsewhere("10-15", moveBy(1), "all")
      expect(dismiss).toHaveBeenCalledTimes(1)
      await elsewhere("10-16", moveHours(-23), "all")
      const before = dump(database)
      expect(linesShown()).toHaveLength(10)
      expect(linesShown()[2]).toBe("10-29 Basketball")
      await pass(ms)
      await act(async () => sheet.mock.lastCall?.[1](2))
      await pass(GONE_AFTER_MS - ms)
      expect(dump(database)).toEqual(before)
      expect(sheet).toHaveBeenCalledTimes(1)
      expect(router.back).toHaveBeenCalledTimes(1)
      expect(alert.mock.calls).toEqual([[CHANGED]])
      sheet.mockRestore()
      dismiss.mockRestore()
    },
  )

  it("waits for a date that is missing for a moment", async () => {
    await open()
    const day = "2026-10-29"
    const marks = [{ date: { event: BASKET.uid, day }, hidden: true }]
    await act(async () => {
      saveEvents({ rows: [BASKET], marks })
      jest.advanceTimersByTime(0)
    })
    shows("October 29")
    await pass(GONE_AFTER_MS - 1)
    await act(async () => {
      saveEvents({ rows: [BASKET], marks: [] })
      jest.advanceTimersByTime(0)
    })
    await staysOpen()
    await takesTask("10-29")
  })

  it("closes when the date is back after the app slept", async () => {
    await open()
    await elsewhere("10-22", rename, "following")
    await pass(150)
    jest.setSystemTime(Date.now() + 2 * GONE_AFTER_MS)
    await receive(BASKET)
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(alert.mock.calls).toEqual([[CHANGED]])
  })

  it("closes too when the student adds a task just as the date is back", async () => {
    await open()
    await elsewhere("10-22", rename, "following")
    jest.setSystemTime(Date.now() + 2 * GONE_AFTER_MS)
    await act(async () => {
      saveEvents({ rows: [BASKET], marks: [] })
      const date = ofSeenDate(requestOn("10-29", deletion))
      addTask({ ...date, zone: "Europe/Paris" }, "Whistle")
      jest.advanceTimersByTime(0)
    })
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(alert.mock.calls).toEqual([[CHANGED]])
    // What was written stays.
    expect(linesShown()).toContain("10-29 Basketball Whistle")
  })

  it("closes once, with one message, while its page is slow to go", async () => {
    await open()
    await elsewhere("10-22", rename, "following")
    await closes(CHANGED)
    await receive(BASKET)
    await receive(BASKET, DENTIST)
    await pass(GONE_AFTER_MS)
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(alert).toHaveBeenCalledTimes(1)
  })

  it.each<[string, string, Parameters<typeof editDates>]>([
    ["its series is cut before it", CHANGED, ["10-22", rename, "following"]],
    ["that date changes alone", CHANGED, ["10-29", moveBy(1), "this"]],
    ["that date has another title", CHANGED, ["10-29", rename, "this"]],
    [
      "it gets its first task there",
      CHANGED,
      ["10-29", () => ({ do: "own" }), "this"],
    ],
  ])("closes when %s, and says it once", async (_, sentence, edit) => {
    await open()
    await elsewhere(...edit)
    shows("October 29")
    expect(hero()).toHaveTextContent(/Basketball/)
    await closes(sentence)
    await pass(10 * GONE_AFTER_MS)
    expect(alert).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["is deleted", () => void editDates("10-29", deletion, "this")],
    [
      "goes back to its series",
      () => {
        db.delete(checklistItems).run()
        saveEvents({ rows: [BASKET], marks: [] })
      },
    ],
  ])("says that a text was not saved when its date %s", async (_, change) => {
    editDates("10-29", rename, "this")
    addTask(requestOn("10-29", deletion).event, "Shoes")
    await open()
    const field = screen.getByTestId(/^checklist-input-/u)
    await fireEvent(field, "focus")
    // A letter comes before the screen reads the rows again.
    const tellScreens = holdChanges()
    change()
    const before = dump(database)
    await fireEvent.changeText(field, "Shoes and water")
    expect(dump(database)).toEqual(before)
    await act(async () => {
      tellScreens()
      jest.advanceTimersByTime(0)
    })
    expect(screen.getByDisplayValue("Shoes and water")).toBeOnTheScreen()
    await closes(NOT_SAVED)
  })
})

describe("an event that shows once and is deleted elsewhere", () => {
  beforeEach(() => {
    mockParams.mockReturnValue({ uid: DENTIST.uid })
    saveEvents({ rows: [DENTIST], marks: [] })
    addTask(DENTIST.uid, "Shoes")
  })

  // The line is gone before it can say anything.
  it.each(["before", "together with"])(
    "says that a text was not saved when it comes %s the rows",
    async (when) => {
      await open()
      const field = screen.getByTestId(/^checklist-input-/u)
      await fireEvent(field, "focus")
      const tellScreens = holdChanges()
      editDates("10-27", deletion, "this")
      const before = dump(database)
      const type = () => fireEvent.changeText(field, "Shoes and water")
      if (when === "before") await type()
      await act(async () => {
        if (when !== "before") void type()
        tellScreens()
        jest.advanceTimersByTime(0)
      })
      expect(dump(database)).toEqual(before)
      expect(screen.queryByTestId("event-details-hero")).toBeNull()
      screen.getByText("This event is no longer available.")
      await pass(10 * GONE_AFTER_MS)
      expect(alert.mock.calls).toEqual([[NOT_SAVED]])
      expect(router.back).not.toHaveBeenCalled()
    },
  )

  it("has changed when an undo made it again, once its series stopped before it", async () => {
    const until = otherRule({ until: "2026-10-15" })
    const stopped = { ...BASKET, repeat: until }
    saveEvents({ rows: [stopped, ON_FRIDAY], marks: [] })
    mockParams.mockReturnValue({ uid: ON_FRIDAY.uid })
    await open()
    shows("October 23")
    await receive(stopped, { ...ON_FRIDAY, uid: "friday-again" })
    await closes(CHANGED)
  })

  it("says nothing of a text that was saved", async () => {
    await open()
    const field = screen.getByTestId(/^checklist-input-/u)
    await fireEvent(field, "focus")
    await fireEvent.changeText(field, "Shoes and water")
    await elsewhere("10-27", deletion, "this")
    screen.getByText("This event is no longer available.")
    await pass(10 * GONE_AFTER_MS)
    expect(alert).not.toHaveBeenCalled()
  })
})

describe("an edit of the student here", () => {
  const isOwn = () => {
    const { event } = requestOn("10-29", deletion)
    expect(event).not.toBe(BASKET.uid)
    return event
  }

  it("keeps the date open when its first task gives it an event of its own", async () => {
    await open()
    await takesTask("10-29")
    const event = isOwn()
    shows("October 29")
    await fireEvent.changeText(
      screen.getByTestId(/^checklist-input-/u),
      "Water",
    )
    await staysOpen()
    // The next one goes to the same event.
    await fireEvent.press(screen.getByTestId("checklist-add"))
    await pass(0)
    expect(readTasks().tasks.map(({ item }) => item.eventUid)).toEqual([
      event,
      event,
    ])
    expect(linesShown()).toContain("10-29 Basketball Water ")
    expect(recordError).not.toHaveBeenCalled()
  })

  it("keeps it open when an exam mark does, and takes the next edit", async () => {
    await open()
    await press("Mark as exam")
    await pass(0)
    const event = isOwn()
    shows("October 29")
    await staysOpen()
    await takesTask("10-29")
    expect(requestOn("10-29", deletion).event).toBe(event)
  })

  // Between two real presses, the screen is always drawn again.
  it.each([
    ["Mark as exam", 0],
    ["checklist-add", 1],
  ])(
    "writes on no other date when a press comes before it is drawn, %s first",
    async (first, count) => {
      await open()
      const add = screen.getByTestId("checklist-add")
      const edit =
        first === "checklist-add"
          ? add
          : screen.getByRole("menuitem", { name: first })
      await act(async () => {
        await fireEvent.press(edit)
        await fireEvent.press(add)
      })
      await staysOpen()
      expect(screen.getByText(NOT_SAVED)).toBeTruthy()
      const event = isOwn()
      const held = () => readTasks().tasks.map(({ item }) => item.eventUid)
      expect(held()).toEqual(Array(count).fill(event))

      await fireEvent.press(add)
      expect(held()).toEqual(Array(count + 1).fill(event))
    },
  )

  it("moves no other date of its day", async () => {
    // In UTC, 25 October has two dates of it in Paris: at 00:30 and at 23:30.
    const daily = {
      ...BASKET,
      startsAt: "2026-10-24T22:30:00.000Z",
      endsAt: "2026-10-24T22:45:00.000Z",
      repeat: otherRule({ from: "2026-10-24", unit: "day", zone: "UTC" }),
    }
    saveEvents({ rows: [daily], marks: [] })
    mockParams.mockReturnValue({ uid: BASKET.uid, day: "2026-10-25" })
    await open()
    expect(hero()).toHaveTextContent(/23:30/)
    const zone = "Europe/Paris"
    await act(async () => {
      const early = requestOn("10-24", deletion)
      addTask({ ...ofSeenDate(early), zone }, "Shoes")
      jest.advanceTimersByTime(0)
    })
    expect(hero()).toHaveTextContent(/23:30/)
    expect(screen.queryByTestId(/^checklist-input-/u)).toBeNull()
    await staysOpen()
  })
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

  // It can be another date that was moved there before it stopped to repeat.
  it.each([
    ["the same hours", { startsAt, endsAt }],
    ["other hours", { startsAt: "2026-10-15T17:30:00.000Z", endsAt }],
  ])("closes, with %s", async (_, hours) => {
    await open()
    shows("October 15")
    await stop(hours)
    shows("October 15")
    await fireEvent.press(screen.getByTestId("checklist-add"))
    expect(readTasks().tasks).toEqual([])
    await closes(CHANGED)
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
  addTask(requestOn("10-29", deletion).event, "Shoes")
  await open()
  const field = screen.getByTestId(/^checklist-input-/u)
  await fireEvent(field, "focus")
  await fireEvent.changeText(field, "Shoes and water")
  await elsewhere("10-29", deletion, "this")
  await screen.unmount()
  expect(linesShown().join()).not.toContain("water")
  expect(recordError).not.toHaveBeenCalled()
})

it("follows an event of its own wherever it goes", async () => {
  editDates("10-29", rename, "this")
  await open()
  await elsewhere("10-29", moveBy(1), "this")
  shows("October 30")
  await elsewhere("10-15", stopHere, "following")
  // A date that the student changed stays when its series stops.
  shows("October 30")
  await staysOpen()
  await takesTask("10-30")
})

it("closes when its own event goes, and its series has that date again", async () => {
  editDates("10-29", rename, "this")
  await open()
  expect(hero()).toHaveTextContent(/Handball/)
  await receive(BASKET)
  expect(hero()).toHaveTextContent(/Handball/)
  await closes(CHANGED)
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

describe("once it repeats, with an event that has its day", () => {
  const once = { ...PRACTICE, repeat: null }
  const partOf = JSON.stringify({ event: PRACTICE.uid, day: "2026-10-22" })
  const own = { ...once, uid: "own", partOf }
  const repeating = {
    ...PRACTICE,
    repeat: otherRule({ from: "2026-10-22" }),
  }
  beforeEach(() => {
    mockParams.mockReturnValue({ uid: PRACTICE.uid })
    saveEvents({ rows: [once], marks: [] })
  })

  it.each([
    ["a task alone made it", own],
    ["it was changed", { ...own, title: "Shoes" }],
  ])("closes when %s", async (_, other) => {
    await open()
    await receive(repeating, other)
    expect(hero()).toHaveTextContent(/Basketball/)
    await closes(CHANGED)
  })
})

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

it("stays on its day when the event repeats from another one, then closes for good", async () => {
  mockParams.mockReturnValue({ uid: PRACTICE.uid })
  saveEvents({ rows: [{ ...PRACTICE, repeat: null }], marks: [] })
  await open()
  shows("October 22")
  await receive({ ...BASKET, uid: PRACTICE.uid })
  expect(linesShown()).toContain("10-15 Basketball")
  shows("October 22")
  expect(screen.getByTestId("event-details-repeat")).toBeOnTheScreen()
  await receive({ ...BASKET, uid: PRACTICE.uid, repeat: null })
  shows("October 22")
  // Nothing is left on its day.
  await closes()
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
