import { act, cleanup, fireEvent, render } from "@testing-library/react-native"
import { router, useLocalSearchParams } from "expo-router"

import { haptics } from "@/design"
import {
  groupTasks,
  type TasksHub,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import i18n from "@/i18n"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { timedEvent } from "@/test-support/tasks-hub-fixtures"

import { QuickAddTaskScreen } from "./quick-add-task-screen"

// The quick-add sheet over a mocked hub read + write hook; the iOS sheet header
// renders through the shared Stack toolbar mock (Add is the checkmark button).

jest.mock("@/features/tasks-hub/data", () => ({
  ...jest.requireActual("@/features/tasks-hub/data"),
  useTasksHub: jest.fn(),
  useTaskActions: jest.fn(),
}))
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useLocalSearchParams: jest.fn(),
}))

const mockUseTasksHub = useTasksHub as jest.Mock
const mockUseTaskActions = useTaskActions as jest.Mock
const mockParams = useLocalSearchParams as jest.Mock
const mockBack = router.back as jest.Mock

const ZONE = "Europe/Paris"
const NOW = new Date("2026-12-14T09:00:00Z")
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
type View = Awaited<ReturnType<typeof render>>
const addButton = (view: View) => view.getByTestId("toolbar-button-checkmark")

beforeEach(async () => {
  jest.clearAllMocks()
  stackToolbarMock.reset()
  await i18n.changeLanguage("en")
  addTask.mockResolvedValue(true)
  mockParams.mockReturnValue({})
  mockUseTasksHub.mockReturnValue(hub())
  mockUseTaskActions.mockReturnValue({
    setChecked: jest.fn(),
    addTask,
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
  it("lists the upcoming classes with their time and room", async () => {
    const view = await render(<QuickAddTaskScreen />)
    expect(view.getByText("TD Bases de données")).toBeTruthy()
    expect(view.getByText("Today · 13:30 · Salle 204")).toBeTruthy()
    expect(view.getByText("Tue 15 · 08:00")).toBeTruthy()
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
    expect(addTask).toHaveBeenCalledWith("cm-res", "Rendre le TP")
    expect(haptics.success).toHaveBeenCalled()
    expect(mockBack).toHaveBeenCalled()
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
    expect(addTask).toHaveBeenCalledWith("td-bdd", "Lire")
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

  it("explains when there is no upcoming class", async () => {
    mockUseTasksHub.mockReturnValue(hub([]))
    const view = await render(<QuickAddTaskScreen />)
    expect(view.getByText("No upcoming classes")).toBeTruthy()
  })
})
