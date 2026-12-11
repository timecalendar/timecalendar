import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from "@testing-library/react-native"

import { haptics } from "@/design"
import {
  groupTasks,
  type HubTask,
  type TasksHub,
  type UpcomingExam,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { checklistItem, timedEvent } from "@/test-support/tasks-hub-fixtures"

import { TasksHubScreen, UNDO_TIMEOUT_MS } from "./tasks-hub-screen"

// The hub screen over a mocked hub read + write hook (the selectors run for
// real to build the groups); copy comes from the real English catalog.

jest.mock("@/features/tasks-hub/data", () => ({
  ...jest.requireActual("@/features/tasks-hub/data"),
  useTasksHub: jest.fn(),
  useTaskActions: jest.fn(),
}))

const mockPush = jest.fn()
jest.mock("expo-router", () => ({
  router: { push: (href: string) => mockPush(href) },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const mockUseTasksHub = useTasksHub as jest.Mock
const mockUseTaskActions = useTaskActions as jest.Mock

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
const past = timedEvent(
  "past",
  "2026-12-10T08:00:00Z",
  "2026-12-10T09:00:00Z",
  {
    title: "CM Réseaux",
  },
)
const partiel = timedEvent(
  "partiel",
  "2026-12-17T07:30:00Z",
  "2026-12-17T09:30:00Z",
  {
    title: "Partiel BDD",
    location: "Hall C",
  },
)

function hub(
  tasks: HubTask[],
  exams: UpcomingExam[] = [],
  ready = true,
): TasksHub {
  const groups = groupTasks(tasks, NOW, ZONE)
  return {
    ready,
    now: NOW,
    zone: ZONE,
    groups,
    exams,
    pickerEvents: [],
    summary: {
      overdue: 0,
      today: 0,
      open: groups.openCount,
      nextExam: exams[0],
    },
  }
}

const setChecked = jest.fn()

beforeEach(async () => {
  jest.useRealTimers()
  jest.clearAllMocks()
  setChecked.mockReset()
  setChecked.mockResolvedValue(true)
  mockUseTaskActions.mockReturnValue({
    setChecked,
    addTask: jest.fn(),
    failed: false,
  })
  jest.spyOn(haptics, "selection").mockImplementation(() => undefined)
  jest.spyOn(haptics, "error").mockImplementation(() => undefined)
  await i18n.changeLanguage("en")
})

// No jest.restoreAllMocks(): it would also drop the suite-wide AccessibilityInfo
// spies (see test-support/platform.ts); the haptics spies are file-scoped.
afterEach(async () => {
  await cleanup()
})

describe("TasksHubScreen", () => {
  it("shows a loading state until the hub is ready", async () => {
    mockUseTasksHub.mockReturnValue(hub([], [], false))
    const view = await render(<TasksHubScreen />)
    expect(view.getByTestId("tasks-hub-loading")).toBeTruthy()
  })

  it("shows warm empty states and opens quick-add", async () => {
    mockUseTasksHub.mockReturnValue(hub([]))
    const view = await render(<TasksHubScreen />)
    expect(view.getByText("No tasks yet")).toBeTruthy()
    expect(view.getByText("No exams in sight")).toBeTruthy()
    await fireEvent.press(view.getByTestId("tasks-hub-empty-add"))
    expect(mockPush).toHaveBeenCalledWith("/task-add")
  })

  it("groups open tasks under their bucket with the owning class pill", async () => {
    mockUseTasksHub.mockReturnValue(
      hub([
        {
          item: checklistItem("t1", "td-bdd", { content: "Rendre le TP" }),
          owner: bdd,
        },
        {
          item: checklistItem("t2", "past", { content: "Relire le cours" }),
          owner: past,
        },
      ]),
    )
    const view = await render(<TasksHubScreen />)

    expect(
      view.getByTestId("tasks-hub-bucket-overdue-title"),
    ).toHaveTextContent("Overdue")
    expect(view.getByTestId("tasks-hub-bucket-today-title")).toHaveTextContent(
      "Today",
    )
    expect(view.getByText("Rendre le TP")).toBeTruthy()
    expect(
      view.getByText("TD Bases de données · 13:30 · Salle 204"),
    ).toBeTruthy()
    expect(view.getByText("CM Réseaux · Thu 10 · 09:00")).toBeTruthy()
    expect(view.queryByTestId("tasks-hub-completed")).toBeNull()

    const check = view.getByTestId("tasks-hub-check-t1")
    expect(check.props.accessibilityRole).toBe("checkbox")
    expect(check.props.accessibilityState).toEqual({ checked: false })
    expect(check.props.accessibilityLabel).toBe("Rendre le TP")

    await fireEvent.press(view.getByTestId("tasks-hub-owner-t1"))
    expect(mockPush).toHaveBeenCalledWith("/event-details/td-bdd")
  })

  describe("a long Overdue backlog", () => {
    // One overdue task per past class, `days` days before NOW (newest first
    // = smallest `days`), plus one task due today that must stay reachable.
    function overdueTask(days: number): HubTask {
      const start = new Date(NOW.getTime() - days * 86_400_000 - 3_600_000)
      const owner = timedEvent(
        `old-${days}`,
        start.toISOString(),
        new Date(start.getTime() + 3_600_000).toISOString(),
        { title: `Old class ${days}` },
      )
      return {
        item: checklistItem(`o${days}`, owner.id, {
          content: `Overdue ${days}`,
        }),
        owner,
      }
    }
    const todayTask: HubTask = {
      item: checklistItem("today", "td-bdd", { content: "Rendre le TP" }),
      owner: bdd,
    }
    const backlog = (count: number) =>
      // Shuffled on purpose: the bucket orders by recency, not input order.
      Array.from({ length: count }, (_, i) => overdueTask(i + 1)).reverse()

    async function renderHub(tasks: HubTask[]) {
      mockUseTasksHub.mockReturnValue(hub(tasks))
      return render(<TasksHubScreen />)
    }
    const overdueIds = (view: Awaited<ReturnType<typeof renderHub>>) =>
      within(view.getByTestId("tasks-hub-bucket-overdue"))
        .getAllByTestId(/^tasks-hub-task-[^-]+$/u)
        .map((row) => row.props.testID as string)

    it("lists five or fewer overdue tasks directly, with no expander", async () => {
      const view = await renderHub([...backlog(5), todayTask])
      expect(overdueIds(view)).toEqual(
        [1, 2, 3, 4, 5].map((d) => `tasks-hub-task-o${d}`),
      )
      expect(view.queryByTestId("tasks-hub-overdue-toggle")).toBeNull()
      expect(view.getByTestId("tasks-hub-task-today")).toBeTruthy()
    })

    it("shows the five most recent, then reveals and folds the rest", async () => {
      const view = await renderHub([...backlog(32), todayTask])
      expect(overdueIds(view)).toEqual(
        [1, 2, 3, 4, 5].map((d) => `tasks-hub-task-o${d}`),
      )
      expect(view.queryByTestId("tasks-hub-task-o6")).toBeNull()
      // Today is not buried under the backlog.
      expect(view.getByTestId("tasks-hub-task-today")).toBeTruthy()

      const toggle = () => view.getByTestId("tasks-hub-overdue-toggle")
      expect(toggle()).toHaveTextContent("Show 27 more overdue tasks")
      expect(toggle().props.accessibilityState).toMatchObject({
        expanded: false,
      })

      await fireEvent.press(toggle())
      expect(haptics.selection).toHaveBeenCalled()
      expect(overdueIds(view)).toHaveLength(32)
      expect(overdueIds(view).at(-1)).toBe("tasks-hub-task-o32")
      expect(toggle()).toHaveTextContent("Show fewer overdue tasks")
      expect(toggle().props.accessibilityState).toMatchObject({
        expanded: true,
      })

      await fireEvent.press(toggle())
      expect(overdueIds(view)).toHaveLength(5)
    })

    it("counts the hidden tasks in French, singular and plural", async () => {
      await i18n.changeLanguage("fr")
      const one = await renderHub(backlog(6))
      expect(one.getByTestId("tasks-hub-overdue-toggle")).toHaveTextContent(
        "Afficher 1 autre tâche en retard",
      )
      await cleanup()
      const many = await renderHub(backlog(9))
      expect(many.getByTestId("tasks-hub-overdue-toggle")).toHaveTextContent(
        "Afficher 4 autres tâches en retard",
      )
    })
  })

  it("ticks a task with haptics and offers Undo", async () => {
    mockUseTasksHub.mockReturnValue(
      hub([
        {
          item: checklistItem("t1", "td-bdd", { content: "Rendre le TP" }),
          owner: bdd,
        },
      ]),
    )
    const view = await render(<TasksHubScreen />)

    await act(async () => {
      fireEvent.press(view.getByTestId("tasks-hub-check-t1"))
    })
    expect(haptics.selection).toHaveBeenCalled()
    expect(setChecked).toHaveBeenCalledWith("t1", true)
    expect(view.getByText("Task completed")).toBeTruthy()

    await act(async () => {
      fireEvent.press(view.getByText("Undo"))
    })
    expect(setChecked).toHaveBeenLastCalledWith("t1", false)
    expect(view.queryByText("Task completed")).toBeNull()
  })

  it("dismisses the Undo banner on its own", async () => {
    jest.useFakeTimers()
    mockUseTasksHub.mockReturnValue(
      hub([
        { item: checklistItem("t1", "td-bdd", { content: "A" }), owner: bdd },
      ]),
    )
    const view = await render(<TasksHubScreen />)
    await act(async () => {
      fireEvent.press(view.getByTestId("tasks-hub-check-t1"))
    })
    expect(view.getByTestId("tasks-hub-undo")).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(UNDO_TIMEOUT_MS)
    })
    expect(view.queryByTestId("tasks-hub-undo")).toBeNull()
  })

  it("plays an error haptic and shows the notice when a write fails", async () => {
    setChecked.mockResolvedValue(false)
    mockUseTasksHub.mockReturnValue(
      hub([
        { item: checklistItem("t1", "td-bdd", { content: "A" }), owner: bdd },
      ]),
    )
    const view = await render(<TasksHubScreen />)
    await act(async () => {
      fireEvent.press(view.getByTestId("tasks-hub-check-t1"))
    })
    expect(haptics.error).toHaveBeenCalled()
    expect(view.queryByTestId("tasks-hub-undo")).toBeNull()

    mockUseTaskActions.mockReturnValue({
      setChecked,
      addTask: jest.fn(),
      failed: true,
    })
    await view.rerender(<TasksHubScreen />)
    expect(
      view.getByText("The task couldn’t be saved. Try again."),
    ).toBeTruthy()
  })

  it("celebrates when everything is done and folds the completed tasks", async () => {
    mockUseTasksHub.mockReturnValue(
      hub([
        {
          item: checklistItem("t1", "td-bdd", {
            content: "Rendre le TP",
            isChecked: true,
          }),
          owner: bdd,
        },
      ]),
    )
    const view = await render(<TasksHubScreen />)

    expect(view.getByText("All done, nice work!")).toBeTruthy()
    expect(view.queryByText("Rendre le TP")).toBeNull()
    await fireEvent.press(view.getByTestId("tasks-hub-completed-toggle"))
    expect(view.getByText("Rendre le TP")).toBeTruthy()
    expect(
      view.getByTestId("tasks-hub-check-t1").props.accessibilityState,
    ).toEqual({
      checked: true,
    })
  })

  it("renders the exam countdown strip linking to each exam", async () => {
    mockUseTasksHub.mockReturnValue(
      hub(
        [],
        [
          { event: bdd, countdown: { kind: "today" } },
          { event: partiel, countdown: { kind: "days", days: 3 } },
        ],
      ),
    )
    const view = await render(<TasksHubScreen />)

    expect(
      view.getByTestId("tasks-hub-exam-countdown-partiel-label", {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent("D-3")
    const tile = view.getByTestId("tasks-hub-exam-partiel")
    expect(tile.props.accessibilityLabel).toBe(
      "In 3 days · Partiel BDD · Thu 17 · 08:30 · Hall C",
    )
    expect(
      view.getByTestId("tasks-hub-exam-countdown-td-bdd-label", {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent("Today")
    await fireEvent.press(tile)
    expect(mockPush).toHaveBeenCalledWith("/event-details/partiel")
  })

  it("speaks French countdowns", async () => {
    await i18n.changeLanguage("fr")
    mockUseTasksHub.mockReturnValue(
      hub([], [{ event: partiel, countdown: { kind: "days", days: 3 } }]),
    )
    const view = await render(<TasksHubScreen />)
    expect(
      view.getByTestId("tasks-hub-exam-countdown-partiel-label", {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent("J-3")
    expect(
      view.getByTestId("tasks-hub-exam-partiel").props.accessibilityLabel,
    ).toBe("Dans 3 jours · Partiel BDD · Jeu 17 · 08:30 · Hall C")
  })

  describe("on Android", () => {
    usePlatform("android")

    it("steps the FAB aside while Undo shows", async () => {
      mockUseTasksHub.mockReturnValue(
        hub([
          {
            item: checklistItem("t1", "td-bdd", { content: "A" }),
            owner: bdd,
          },
        ]),
      )
      const view = await render(<TasksHubScreen />)
      expect(view.getByTestId("tasks-hub-add")).toBeTruthy()

      await act(async () => {
        fireEvent.press(view.getByTestId("tasks-hub-check-t1"))
      })
      expect(view.getByTestId("tasks-hub-undo")).toBeTruthy()
      expect(view.queryByTestId("tasks-hub-add")).toBeNull()

      await act(async () => {
        fireEvent.press(view.getByText("Undo"))
      })
      expect(view.getByTestId("tasks-hub-add")).toBeTruthy()
    })
  })
})
