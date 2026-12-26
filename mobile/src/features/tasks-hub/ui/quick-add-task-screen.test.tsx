import { act, cleanup, fireEvent, render } from "@testing-library/react-native"
import { indexTimetable } from "@timecalendar/client-core/classes"
import { router, useLocalSearchParams } from "expo-router"

import { haptics } from "@/design"
import { type CalendarEvent, toSchoolClass } from "@/features/calendar/data"
import type { TaskUndo } from "@/features/event-checklists/data"
import {
  groupTasks,
  type TasksHub,
  useTask,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import i18n from "@/i18n"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { checklistItem, timedEvent } from "@/test-support/tasks-hub-fixtures"
import { dateKey, inSeries } from "@/test-support/weekly-series"

import { useAttachedTask } from "./attached-task"
import { QuickAddTaskScreen } from "./quick-add-task-screen"

// The quick-add sheet over a mocked hub read + write hook; the iOS sheet header
// renders through the shared Stack toolbar mock (Add is the checkmark button).

jest.mock("@/features/tasks-hub/data", () => ({
  ...jest.requireActual("@/features/tasks-hub/data"),
  useTask: jest.fn(),
  useTasksHub: jest.fn(),
  useTaskActions: jest.fn(),
}))
/** The classes of the last `hub()`. */
let mockIndex = indexTimetable([], [])
jest.mock("@/features/event-checklists/data", () => ({
  ...jest.requireActual<object>("@/features/event-checklists/data"),
  useTimetable: () => ({ index: mockIndex }),
}))
// The date on the real database: `quick-add-elsewhere.sqlite.test.tsx`.
jest.mock("@/features/personal-events/data", () => ({
  ...jest.requireActual<object>("@/features/personal-events/data"),
  useFollowedDate: (start: object | null) =>
    start && { ...start, isAway: false, isStillThere: true },
}))
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useLocalSearchParams: jest.fn(),
}))

const mockUseTask = useTask as jest.Mock
const mockUseTasksHub = useTasksHub as jest.Mock
const mockUseTaskActions = useTaskActions as jest.Mock
const mockParams = useLocalSearchParams as jest.Mock
const mockBack = router.back as jest.Mock

const ZONE = "Europe/Paris"
const NOW = new Date("2026-12-14T09:00:00Z")

/** A class goes to the write as the sheet shows it, not by its id alone. */
const asShown = ({ id, title, startsAt }: CalendarEvent): unknown =>
  expect.objectContaining({
    uid: id,
    title,
    start: startsAt.toISOString().replace(".000", ""),
  })
const bdd = timedEvent(
  "td-bdd",
  "2026-12-14T12:30:00Z",
  "2026-12-14T14:00:00Z",
  {
    title: "TD Bases de données",
    location: "Salle 204",
  },
)
const reseaux = timedEvent(
  "cm-res",
  "2026-12-15T07:00:00Z",
  "2026-12-15T09:00:00Z",
  {
    title: "CM Réseaux",
  },
)

function hub(pickerEvents = [bdd, reseaux]): TasksHub {
  mockIndex = indexTimetable(pickerEvents.map(toSchoolClass), [])
  return {
    ready: true,
    now: NOW,
    zone: ZONE,
    groups: groupTasks([], NOW, ZONE),
    exams: [],
    pickerEvents,
    summary: { overdue: 0, today: 0, open: 0, nextExam: undefined },
  }
}

const addTask = jest.fn()
const changeTask = jest.fn()
const EDITS: TaskUndo = [{ do: "delete", kind: "task", record: "lost-1" }]
type View = Awaited<ReturnType<typeof render>>
const addButton = (view: View) => view.getByTestId("toolbar-button-checkmark")

beforeEach(async () => {
  jest.clearAllMocks()
  stackToolbarMock.reset()
  await i18n.changeLanguage("en")
  addTask.mockResolvedValue(true)
  changeTask.mockResolvedValue(EDITS)
  mockUseTask.mockReturnValue(undefined)
  mockParams.mockReturnValue({})
  mockUseTasksHub.mockReturnValue(hub())
  mockUseTaskActions.mockReturnValue({
    setChecked: jest.fn(),
    addTask,
    changeTask,
    failed: false,
  })
  jest.spyOn(haptics, "selection").mockImplementation(() => undefined)
  jest.spyOn(haptics, "success").mockImplementation(() => undefined)
  jest.spyOn(haptics, "error").mockImplementation(() => undefined)
})

// No jest.restoreAllMocks(): it would also drop the suite-wide AccessibilityInfo
// spies (see test-support/platform.ts); the haptics spies are file-scoped.
afterEach(async () => {
  await cleanup()
})

describe("QuickAddTaskScreen", () => {
  it("lists the upcoming classes under their day, with time and room", async () => {
    const view = await render(<QuickAddTaskScreen />)
    expect(
      view
        .getAllByTestId(/^task-add-day-/u)
        .map((h) => [h.props.testID, h.props.children]),
    ).toEqual([
      ["task-add-day-2026-12-14", "Today"],
      ["task-add-day-2026-12-15", "Tomorrow"],
    ])
    expect(view.getByText("TD Bases de données")).toBeTruthy()
    expect(view.getByText("13:30, Salle 204")).toBeTruthy()
    expect(view.getByText("08:00")).toBeTruthy()
    expect(addButton(view).props.accessibilityState).toMatchObject({
      disabled: true,
    })
  })

  it("adds the typed task to the picked class and closes", async () => {
    const view = await render(<QuickAddTaskScreen />)
    await fireEvent.changeText(
      view.getByTestId("task-add-content-input"),
      "Rendre le TP",
    )
    await fireEvent.press(view.getByTestId("task-add-event-cm-res"))
    expect(haptics.selection).toHaveBeenCalled()
    expect(addButton(view).props.accessibilityState).toMatchObject({
      disabled: false,
    })

    await act(async () => {
      fireEvent.press(addButton(view))
    })
    expect(addTask).toHaveBeenCalledWith(asShown(reseaux), "Rendre le TP")
    expect(haptics.success).toHaveBeenCalled()
    expect(mockBack).toHaveBeenCalled()
  })

  it("adds the task to the date that is picked of an event that repeats", async () => {
    const practice = (day: string) =>
      timedEvent("basket", `${day}T17:30:00Z`, `${day}T19:00:00Z`, {
        identity: { source: "personal", uid: "basket", day },
        userCalendarId: undefined,
        series: inSeries(),
      })
    const dates = ["2026-12-17", "2026-12-24"].map(practice)
    mockUseTasksHub.mockReturnValue(hub(dates))
    const view = await render(<QuickAddTaskScreen />)
    await fireEvent.changeText(
      view.getByTestId("task-add-content-input"),
      "Shoes",
    )
    const key = dateKey("basket", "2026-12-24")
    await fireEvent.press(view.getByTestId(`task-add-event-${key}`))
    await act(async () => {
      fireEvent.press(addButton(view))
    })
    expect(addTask).toHaveBeenCalledWith(
      {
        uid: "basket",
        day: "2026-12-24",
        isOnce: false,
        family: "basket",
        startsAt: new Date("2026-12-24T17:30:00Z"),
        zone: ZONE,
      },
      "Shoes",
    )
  })

  it("preselects the class passed as a route param", async () => {
    mockParams.mockReturnValue({ eventUid: "td-bdd" })
    const view = await render(<QuickAddTaskScreen />)
    expect(mockUseTasksHub).toHaveBeenCalledWith({ pinnedEventUid: "td-bdd" })
    await fireEvent.changeText(
      view.getByTestId("task-add-content-input"),
      "Lire",
    )
    await act(async () => {
      fireEvent.press(addButton(view))
    })
    expect(addTask).toHaveBeenCalledWith(asShown(bdd), "Lire")
  })

  it("keeps the sheet open on a failed write", async () => {
    addTask.mockResolvedValue(false)
    mockParams.mockReturnValue({ eventUid: "td-bdd" })
    const view = await render(<QuickAddTaskScreen />)
    await fireEvent.changeText(
      view.getByTestId("task-add-content-input"),
      "Lire",
    )
    await act(async () => {
      fireEvent.press(addButton(view))
    })
    expect(haptics.error).toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()

    mockUseTaskActions.mockReturnValue({
      setChecked: jest.fn(),
      addTask,
      failed: true,
    })
    await view.rerender(<QuickAddTaskScreen />)
    expect(
      view.getByText("The task couldn’t be added. Try again."),
    ).toBeTruthy()
  })

  it("does nothing on submit without a picked class", async () => {
    const view = await render(<QuickAddTaskScreen />)
    const input = view.getByTestId("task-add-content-input")
    await fireEvent.changeText(input, "Lire")
    await act(async () => {
      fireEvent(input, "submitEditing")
    })
    expect(addTask).not.toHaveBeenCalled()
  })

  it("refuses a text that an account would refuse, and never cuts it", async () => {
    mockParams.mockReturnValue({ eventUid: "td-bdd" })
    const view = await render(<QuickAddTaskScreen />)
    const input = () => view.getByTestId("task-add-content-input")
    const message = "2,000 characters at most."

    // One emoji is one character, and the spaces around do not count.
    await fireEvent.changeText(input(), ` ${"😀".repeat(2000)} `)
    expect(view.queryByText(message)).toBeNull()
    expect(addButton(view).props.accessibilityState).toMatchObject({
      disabled: false,
    })

    const long = "é".repeat(2001)
    await fireEvent.changeText(input(), long)
    expect(view.getByText(message)).toBeTruthy()
    expect(addButton(view).props.accessibilityState).toMatchObject({
      disabled: true,
    })
    await act(async () => void fireEvent(input(), "submitEditing"))
    expect(addTask).not.toHaveBeenCalled()
    expect(input().props.value).toBe(long)
    expect(input().props.maxLength).toBeUndefined()

    await act(async () => void (await i18n.changeLanguage("fr")))
    expect(view.getByText(/^2\s000 caractères au maximum\.$/u)).toBeTruthy()
  })

  it("explains when there is no upcoming class, keeping the task field", async () => {
    mockUseTasksHub.mockReturnValue(hub([]))
    const view = await render(<QuickAddTaskScreen />)
    expect(view.getByText("No upcoming classes")).toBeTruthy()
    expect(view.queryByTestId("task-add-picker")).toBeNull()
    expect(view.queryAllByTestId(/^task-add-day-/u)).toEqual([])
    expect(view.getByTestId("task-add-content-input")).toBeTruthy()
  })

  // Opened from a class 3½ weeks out: the hub appends it past the picker's
  // cap; it must show under its own dated header, already selected, and be
  // the class the task attaches to.
  it("shows a pinned far-away class under its date, preselected", async () => {
    const far = timedEvent(
      "cm-far",
      "2027-01-08T09:00:00Z",
      "2027-01-08T11:00:00Z",
      { title: "CM Compilation" },
    )
    mockParams.mockReturnValue({ eventUid: "cm-far" })
    mockUseTasksHub.mockReturnValue(hub([bdd, reseaux, far]))
    const view = await render(<QuickAddTaskScreen />)
    expect(view.getByTestId("task-add-day-2027-01-08")).toHaveTextContent(
      "Fri 8 Jan",
    )
    expect(
      view.getByTestId("task-add-event-cm-far").props.accessibilityState,
    ).toMatchObject({ selected: true })
    expect(
      view.getByTestId("task-add-event-td-bdd").props.accessibilityState,
    ).toMatchObject({ selected: false })

    await fireEvent.changeText(
      view.getByTestId("task-add-content-input"),
      "Préparer le TP",
    )
    await act(async () => {
      fireEvent.press(addButton(view))
    })
    expect(addTask).toHaveBeenCalledWith(asShown(far), "Préparer le TP")
  })

  it.each(["header", "footer"])(
    "removes a class that is gone, with the id %s",
    async (uid) => {
      const consoleError = jest.spyOn(console, "error").mockReturnValue()
      const old = timedEvent(
        uid,
        "2026-12-14T14:00:00Z",
        "2026-12-14T15:00:00Z",
        { title: "Old id" },
      )
      const last = timedEvent(
        "last",
        "2026-12-14T15:00:00Z",
        "2026-12-14T16:00:00Z",
      )
      mockUseTasksHub.mockReturnValue(hub([bdd, old, last]))
      const view = await render(<QuickAddTaskScreen />)
      expect(view.getByText("Old id")).toBeTruthy()

      mockUseTasksHub.mockReturnValue(hub([bdd, last]))
      await view.rerender(<QuickAddTaskScreen />)
      expect(view.getByTestId("task-add-event-last")).toBeTruthy()
      expect(view.queryByText("Old id")).toBeNull()
      expect(consoleError).not.toHaveBeenCalled()
      consoleError.mockRestore()
    },
  )

  it("titles the days in French", async () => {
    await i18n.changeLanguage("fr")
    const monday = timedEvent(
      "td-lun",
      "2026-12-21T08:00:00Z",
      "2026-12-21T10:00:00Z",
    )
    mockUseTasksHub.mockReturnValue(hub([bdd, reseaux, monday]))
    const view = await render(<QuickAddTaskScreen />)
    expect(
      view.getAllByTestId(/^task-add-day-/u).map((h) => h.props.children),
    ).toEqual(["Aujourd’hui", "Demain", "Lun. 21 déc."])
  })
})

describe("QuickAddTaskScreen on a task without a class", () => {
  const onAttached = jest.fn()
  function Hub() {
    useAttachedTask(onAttached)
    return null
  }
  const open = (content = "Rendre le TP") => {
    mockParams.mockReturnValue({ task: "lost-1" })
    mockUseTask.mockReturnValue(checklistItem("lost-1", "gone", { content }))
    return render(
      <>
        <Hub />
        <QuickAddTaskScreen />
      </>,
    )
  }
  const save = (view: View) =>
    act(async () => void fireEvent.press(addButton(view)))

  it("opens on its text, with nothing to save yet", async () => {
    const view = await open()
    expect(mockUseTask).toHaveBeenCalledWith("lost-1")
    expect(stackToolbarMock.screenOptions).toMatchObject({ title: "Edit task" })
    expect(view.getByTestId("task-add-content-input").props).toMatchObject({
      value: "Rendre le TP",
      autoFocus: false,
    })
    expect(addButton(view).props.accessibilityState).toMatchObject({
      disabled: true,
    })
  })

  it("attaches it to the picked class, and lets the list offer to undo", async () => {
    const view = await open()
    await fireEvent.press(view.getByTestId("task-add-event-cm-res"))
    await save(view)
    expect(changeTask).toHaveBeenCalledWith("lost-1", {
      content: undefined,
      target: asShown(reseaux),
    })
    expect(onAttached).toHaveBeenCalledWith({ uuid: "lost-1", undo: EDITS })
    expect(addTask).not.toHaveBeenCalled()
    expect(mockBack).toHaveBeenCalled()
  })

  it("never says that it worked when the class that was picked is gone", async () => {
    const view = await open()
    await fireEvent.press(view.getByTestId("task-add-event-cm-res"))
    await fireEvent.changeText(
      view.getByTestId("task-add-content-input"),
      "Rendre le TP 2",
    )
    mockUseTasksHub.mockReturnValue(hub([bdd]))
    await view.rerender(
      <>
        <Hub />
        <QuickAddTaskScreen />
      </>,
    )
    expect(addButton(view)).toBeDisabled()
    await save(view)
    expect(changeTask).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
    expect(view.getByTestId("task-add-content-input")).toHaveProp(
      "value",
      "Rendre le TP 2",
    )
  })

  it("attaches one that never had a text", async () => {
    const view = await open("")
    await fireEvent.press(view.getByTestId("task-add-event-td-bdd"))
    await save(view)
    expect(changeTask).toHaveBeenCalledWith("lost-1", {
      content: undefined,
      target: asShown(bdd),
    })
  })

  it("attaches a text too long for an account as it is", async () => {
    const long = "é".repeat(2500)
    const view = await open(long)
    expect(view.queryByTestId("task-add-content-input-error")).toBeNull()
    await fireEvent.press(view.getByTestId("task-add-event-td-bdd"))
    await save(view)
    expect(changeTask).toHaveBeenCalledWith("lost-1", {
      content: undefined,
      target: asShown(bdd),
    })

    await fireEvent.changeText(
      view.getByTestId("task-add-content-input"),
      `${long}!`,
    )
    expect(view.getByTestId("task-add-content-input-error")).toBeTruthy()
    expect(addButton(view).props.accessibilityState).toMatchObject({
      disabled: true,
    })
  })

  it("changes the text alone, and never to nothing", async () => {
    const view = await open()
    const input = view.getByTestId("task-add-content-input")
    await fireEvent.changeText(input, " ")
    expect(addButton(view).props.accessibilityState).toMatchObject({
      disabled: true,
    })
    await fireEvent.changeText(input, "Rendre le TP 2")
    await save(view)
    expect(changeTask).toHaveBeenCalledWith("lost-1", {
      content: "Rendre le TP 2",
      eventUid: undefined,
    })
    expect(onAttached).not.toHaveBeenCalled()
  })

  it("stays open when the write failed", async () => {
    changeTask.mockResolvedValue(undefined)
    const view = await open()
    await fireEvent.press(view.getByTestId("task-add-event-cm-res"))
    await save(view)
    expect(haptics.error).toHaveBeenCalled()
    expect(onAttached).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
  })
})
