/** @jest-environment ./jest/node-environment.js */

import {
  act,
  fireEvent,
  render,
  type RenderResult,
  screen,
  waitFor,
} from "@testing-library/react-native"
import { setRenderResult } from "@testing-library/react-native/dist/screen"
import type { ReactElement } from "react"
import { Alert } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { useCalendarEventsSnapshot } from "@/features/calendar/data"
import { AgendaList } from "@/features/calendar/ui/agenda-list"
import { EventDetailsScreen } from "@/features/calendar/ui/event-details-screen"
import { addTask, removeTask } from "@/features/event-checklists/data"
import PersonalEventFormScreen from "@/features/personal-events/ui/personal-event-form-screen"
import { PersonalEventsList } from "@/features/personal-events/ui/personal-events-list"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { renderHeaderSide } from "@/test-support/header-actions"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { questionTakesAnswers } from "@/test-support/question"
import { linesShown } from "@/test-support/series-requests"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { readTaskRows, saveEvents } from "@/test-support/task-database"
import { BASKET, dateKey, DENTIST } from "@/test-support/weekly-series"

// Each place where a date can be deleted, on the real database: all ask the same question,
// and nothing is written before its answer.

const mockParams = jest.fn((): object => ({}))
jest.mock("expo-router", () => {
  const router = {
    back: jest.fn(),
    push: jest.fn(),
    canDismiss: jest.fn(),
    dismiss: jest.fn(),
  }
  return {
    router,
    useRouter: () => router,
    useFocusEffect: jest.fn(),
    useNavigation: jest.requireActual("@/test-support/form-sheet")
      .mockUseNavigation,
    useLocalSearchParams: () => mockParams(),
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

const NOW = new Date("2026-10-26T08:00:00Z")
const THURSDAY = "2026-10-29"

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["queueMicrotask", "nextTick"] })
  mockParams.mockReturnValue({ uid: BASKET.uid, day: THURSDAY })
  clearAppDatabase(database)
  saveEvents({ rows: [BASKET], marks: [] })
})
afterEach(() => jest.useRealTimers())

const WEEK = {
  from: new Date("2026-10-26T00:00:00Z"),
  to: new Date("2026-11-02T00:00:00Z"),
}
function Agenda() {
  const { events } = useCalendarEventsSnapshot(WEEK)
  return (
    <AgendaList
      events={events}
      window={{ fromDay: "2026-10-26", toDay: "2026-11-02" }}
      focusKey="2026-10-26"
      todayKey="2026-10-26"
      now={NOW}
      checklistProgress={new Map()}
      locale="en"
      displayZone="Europe/Paris"
      onPressEvent={jest.fn()}
      onShowEarlier={jest.fn()}
      onShowLater={jest.fn()}
    />
  )
}

const pressAction = (testID: string) => async () => {
  await fireEvent(screen.getByTestId(testID), "accessibilityAction", {
    nativeEvent: { actionName: "delete" },
  })
}
const press = async (testID: string) => {
  await fireEvent.press(
    screen.getByTestId(testID, { includeHiddenElements: true }),
  )
}

type Way = [string, ReactElement, string, (page: RenderResult) => Promise<void>]
const waysTo = (key: string): Way[] => [
  [
    "the details",
    <EventDetailsScreen key="details" />,
    "event-details-hero",
    async (page) => {
      const bar = await renderHeaderSide(
        stackToolbarMock.screenOptions,
        "right",
      )
      await fireEvent.press(bar.getByTestId("event-details-more"))
      await fireEvent.press(bar.getByTestId("event-details-more-delete"))
      // An event only goes into the last tree: back to the page, where the dialog is.
      setRenderResult(page)
    },
  ],
  [
    "the form",
    <PersonalEventFormScreen key="form" />,
    "personal-event-delete",
    () => press("personal-event-delete"),
  ],
  [
    "a swipe in the list",
    <PersonalEventsList key="list" />,
    `personal-event-row-${key}`,
    () => press(`personal-event-swipe-${key}-delete`),
  ],
  [
    "the menu of the list",
    <PersonalEventsList key="menu" />,
    `personal-event-row-${key}`,
    pressAction(`personal-event-row-${key}`),
  ],
  [
    "the agenda",
    <Agenda key="agenda" />,
    `agenda-event-${key}`,
    pressAction(`agenda-event-${key}`),
  ],
]

const DATE_OF_SERIES = waysTo(dateKey(BASKET.uid, THURSDAY))
describe.each(DATE_OF_SERIES)(
  "a deletion from %s",
  (_, page, shown, requestDelete) => {
    usePlatform("android")

    it("asks which dates, and writes the answer alone", async () => {
      const view = await render(page)
      await waitFor(() => screen.getByTestId(shown))
      const before = dump(database)
      await requestDelete(view)
      expect(screen.getByTestId("personal-event-scope-this")).toHaveTextContent(
        /Oct 29, 2026/u,
      )
      expect(dump(database)).toEqual(before)
      expect(linesShown()).toHaveLength(10)

      await questionTakesAnswers()
      await press("personal-event-scope-confirm")
      expect(linesShown()).toHaveLength(9)
      expect(linesShown().filter((line) => line.startsWith("10-29"))).toEqual(
        [],
      )
    })
  },
)

describe.each(waysTo(DENTIST.uid))(
  "a deletion of an event that shows once, from %s",
  (_, page, shown, requestDelete) => {
    usePlatform("android")

    const askWithATask = async () => {
      const alert = jest.spyOn(Alert, "alert").mockReset()
      mockParams.mockReturnValue({ uid: DENTIST.uid })
      saveEvents({ rows: [DENTIST], marks: [] })
      const card = addTask(DENTIST.uid, "Card")
      const view = await render(
        <GestureHandlerRootView>{page}</GestureHandlerRootView>,
      )
      await waitFor(() => screen.getByTestId(shown))
      const before = dump(database)
      await requestDelete(view)
      const confirm = async () => {
        await questionTakesAnswers()
        await act(async () => alert.mock.lastCall?.[2]?.[1]?.onPress?.())
      }
      return { alert, before, card, confirm }
    }

    it("says that its tasks go too, and waits for the answer", async () => {
      const { alert, before, confirm } = await askWithATask()
      expect(alert).toHaveBeenCalledTimes(1)
      const [, message] = alert.mock.lastCall!
      expect(message).toBe(
        "This event will be permanently deleted.\n1 task will also be deleted.",
      )
      expect(dump(database)).toEqual(before)

      await confirm()
      expect(readTaskRows().size).toBe(0)
      expect(linesShown().some((line) => line.endsWith("Dentist"))).toBe(false)
    })

    it("takes no task that came in the place of the one it told of", async () => {
      const { card, confirm } = await askWithATask()
      await act(async () => {
        removeTask(card)
        addTask(DENTIST.uid, "Shoes")
      })
      await confirm()
      expect(linesShown()).toEqual(["10-27 Dentist Shoes"])
    })
  },
)
