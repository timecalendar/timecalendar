import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from "@testing-library/react-native"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { Alert, StyleSheet } from "react-native"

import { haptics, PaneProvider } from "@/design"
import * as classMarks from "@/features/class-marks/data"
import type { TaskUndo } from "@/features/event-checklists/data"
import type { EventSeries } from "@/features/personal-events"
import {
  countdownFor,
  groupTasks,
  type HubTask,
  type TasksHub,
  type TaskWithoutClass,
  type UpcomingExam,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import i18n from "@/i18n"
import {
  getExams,
  resetMarks,
  setClassExam,
  setLostExams,
} from "@/test-support/class-marks"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { checklistItem, timedEvent } from "@/test-support/tasks-hub-fixtures"
import { dateKey, inSeries } from "@/test-support/weekly-series"
import { Colors, PageRhythm, readableClassAccent } from "@/theme"
import {
  useWorkspaceState,
  WorkspaceProvider,
  type WorkspaceState,
} from "@/workspace"

import { announceAttachedTask } from "./attached-task"
import {
  TasksHubScreen,
  TasksHubView,
  UNDO_TIMEOUT_MS,
} from "./tasks-hub-screen"

// The Deadline Ledger over a mocked hub read + write hook (the selectors run
// for real to build the groups); copy comes from the real catalogs.

jest.mock("@/features/class-marks/data", () =>
  jest.requireActual<object>("@/test-support/class-marks"),
)
jest.mock("@/features/tasks-hub/data", () => ({
  ...jest.requireActual("@/features/tasks-hub/data"),
  useTasksHub: jest.fn(),
  useTaskActions: jest.fn(),
}))

const mockPush = jest.fn()
let mockLeave: (() => void) | undefined
jest.mock("expo-router", () => ({
  router: { push: (href: unknown) => mockPush(href) },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  // As on a screen that stays in front, until a test leaves it.
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react")
    useEffect(() => {
      mockLeave = effect()
      return mockLeave
    }, [effect])
  },
}))

// RN's Jest preset reports a 2x font scale, an accessibility text size; the
// default here is the standard size, and one test raises it.
let mockFontScale = 1
let mockWindowWidth = 390
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: mockWindowWidth,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

const mockUseTasksHub = useTasksHub as jest.Mock
const mockUseTaskActions = useTaskActions as jest.Mock

const ZONE = "Europe/Paris"
// Monday 14 December 2026, 10:00 in Paris.
const NOW = new Date("2026-12-14T09:00:00Z")

const bdd = timedEvent(
  "td-bdd",
  "2026-12-14T12:30:00Z",
  "2026-12-14T14:00:00Z",
  { title: "TD Bases de données", location: "Salle 204" },
)
const past = timedEvent(
  "past",
  "2026-12-10T08:00:00Z",
  "2026-12-10T09:00:00Z",
  { title: "CM Réseaux" },
)
const lab = timedEvent("lab", "2026-12-18T08:00:00Z", "2026-12-18T10:00:00Z", {
  title: "TP Chimie",
})
const partiel = timedEvent(
  "partiel",
  "2026-12-17T07:30:00Z",
  "2026-12-17T09:30:00Z",
  { title: "Partiel BDD", location: "Hall C", color: "#1E5EFF" },
)

const examOf = (event: typeof partiel): UpcomingExam => ({
  event,
  countdown: countdownFor(event, NOW, ZONE),
})

function hub(
  tasks: HubTask[],
  exams: UpcomingExam[] = [],
  ready = true,
  withoutClass: TaskWithoutClass[] = [],
): TasksHub {
  const groups = groupTasks(tasks, NOW, ZONE, withoutClass)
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

const todayTask: HubTask = {
  item: checklistItem("t1", "td-bdd", { content: "Rendre le TP" }),
  owner: bdd,
}
const overdueTask: HubTask = {
  item: checklistItem("t2", "past", { content: "Relire le cours" }),
  owner: past,
}
const labTask: HubTask = {
  item: checklistItem("t3", "lab", { content: "Préparer le compte rendu" }),
  owner: lab,
}
const doneTask: HubTask = {
  item: checklistItem("t4", "td-bdd", {
    content: "Imprimer le sujet",
    isChecked: true,
  }),
  owner: bdd,
}

const setChecked = jest.fn()
const removeTask = jest.fn()
const undoEdit = jest.fn()
const EDITS: TaskUndo = [{ do: "delete", kind: "task", record: "t1" }]

async function renderHub(view: TasksHub) {
  mockUseTasksHub.mockReturnValue(view)
  return render(<TasksHubScreen />)
}

const sectionKeys = (view: Awaited<ReturnType<typeof renderHub>>) =>
  view
    .queryAllByTestId(/^tasks-hub-bucket-[a-zA-Z]+-title$/u)
    .map((title) => (title.props.testID as string).replace(/-title$/u, ""))

/** The tasks between one title of the list and the next, in page order. */
const tasksUnder = (
  view: Awaited<ReturnType<typeof renderHub>>,
  section: string,
) => {
  const ids = view
    .getAllByTestId(
      /^tasks-hub-(?:bucket-[a-zA-Z]+-title|without-class-title|task-(?:lost-)?[a-z0-9]+)$/u,
    )
    .map((node) => node.props.testID as string)
  expect(ids).toContain(`${section}-title`)
  const below = ids.slice(ids.indexOf(`${section}-title`) + 1)
  const next = below.findIndex((id) => id.endsWith("-title"))
  return next === -1 ? below : below.slice(0, next)
}

beforeEach(async () => {
  jest.useRealTimers()
  jest.clearAllMocks()
  resetMarks()
  mockFontScale = 1
  mockWindowWidth = 390
  stackToolbarMock.reset()
  for (const action of [setChecked, removeTask, undoEdit]) {
    action.mockReset()
    action.mockResolvedValue(true)
  }
  removeTask.mockResolvedValue(EDITS)
  mockUseTaskActions.mockReturnValue({
    setChecked,
    addTask: jest.fn(),
    removeTask,
    undoEdit,
    failed: false,
  })
  jest.spyOn(haptics, "selection").mockImplementation(() => undefined)
  jest.spyOn(haptics, "error").mockImplementation(() => undefined)
  jest.spyOn(haptics, "impactMedium").mockImplementation(() => undefined)
  await i18n.changeLanguage("en")
})

// No jest.restoreAllMocks(): it would also drop the suite-wide AccessibilityInfo
// spies (see test-support/platform.ts); the haptics spies are file-scoped.
afterEach(async () => {
  await cleanup()
})

describe("TasksHubScreen", () => {
  it("titles the page with an iOS large title", async () => {
    await renderHub(hub([todayTask]))
    expect(stackToolbarMock.screenOptions).toMatchObject({
      title: "Tasks",
      headerLargeTitleEnabled: true,
    })
  })

  it("shows one locked loading state until the hub is ready", async () => {
    const view = await renderHub(hub([todayTask], [], false))
    expect(view.getByTestId("tasks-hub-loading")).toBeTruthy()
    expect(view.queryByTestId("tasks-hub-empty")).toBeNull()
    expect(view.queryByTestId("tasks-hub-filter")).toBeNull()
    expect(view.getByTestId("tasks-hub-scroll").props.scrollEnabled).toBe(false)
  })

  describe("State D, nothing at all", () => {
    it("is one neutral empty state that opens quick-add", async () => {
      const view = await renderHub(hub([]))
      const empty = view.getByTestId("tasks-hub-empty")
      expect(within(empty).getByText("No tasks")).toBeTruthy()
      expect(
        within(empty).getByText(
          "Tasks you add to a class and exams in the next 30 days show up here.",
        ),
      ).toBeTruthy()
      // Nothing else stacks above or below it.
      expect(sectionKeys(view)).toEqual([])
      expect(view.queryByTestId("tasks-hub-filter")).toBeNull()
      expect(view.queryByTestId("tasks-hub-no-exams")).toBeNull()

      await fireEvent.press(view.getByTestId("tasks-hub-empty-add"))
      expect(mockPush).toHaveBeenCalledWith("/task-add")
    })

    it("neither scrolls, bounces nor shows an indicator, laid out below the header", async () => {
      const view = await renderHub(hub([]))
      const scroll = view.getByTestId("tasks-hub-scroll")
      expect(scroll.props).toMatchObject({
        scrollEnabled: false,
        bounces: false,
        alwaysBounceVertical: false,
        showsVerticalScrollIndicator: false,
        contentInsetAdjustmentBehavior: "never",
      })
    })

    it("still scrolls at accessibility text sizes, where it can overflow", async () => {
      mockFontScale = 2
      const view = await renderHub(hub([]))
      expect(view.getByTestId("tasks-hub-scroll").props).toMatchObject({
        scrollEnabled: true,
        bounces: false,
        alwaysBounceVertical: false,
      })
    })

    it("reads neutrally in French", async () => {
      await i18n.changeLanguage("fr")
      const view = await renderHub(hub([]))
      expect(view.getByText("Aucune tâche")).toBeTruthy()
      expect(
        view.getByText(
          "Les tâches ajoutées à vos cours et les examens des 30 prochains jours s’affichent ici.",
        ),
      ).toBeTruthy()
      expect(view.getByText("Ajouter une tâche")).toBeTruthy()
    })
  })

  describe("State A, tasks and exams", () => {
    const populated = () =>
      hub([todayTask, overdueTask, labTask, doneTask], [examOf(partiel)])

    it("separates upcoming exams into their own card above checkable task buckets", async () => {
      const view = await renderHub(populated())
      expect(view.getByTestId("tasks-hub-exams")).toBeTruthy()
      expect(view.getByTestId("tasks-hub-exams-count")).toHaveTextContent("1")
      expect(
        within(view.getByTestId("tasks-hub-exams")).getByTestId(
          "tasks-hub-exam-partiel",
        ),
      ).toBeTruthy()
      expect(sectionKeys(view)).toEqual([
        "tasks-hub-bucket-overdue",
        "tasks-hub-bucket-today",
        "tasks-hub-bucket-thisWeek",
      ])
      // Checkable task buckets hold tasks only — exams stay in their own card.
      expect(tasksUnder(view, "tasks-hub-bucket-thisWeek")).toEqual([
        "tasks-hub-task-t3",
      ])
      expect(view.getAllByTestId("tasks-hub-exam-partiel")).toHaveLength(1)
      expect(
        view.getByTestId("tasks-hub-bucket-thisWeek-count"),
      ).toHaveTextContent("1")

      const scroll = view.getByTestId("tasks-hub-scroll")
      expect(scroll.props).toMatchObject({
        scrollEnabled: true,
        contentInsetAdjustmentBehavior: "automatic",
      })
      expect(view.queryByTestId("tasks-hub-no-exams")).toBeNull()
      expect(view.queryByText("No exams in sight")).toBeNull()
    })

    it("draws a task row: class ring, title over class, trailing when", async () => {
      const view = await renderHub(populated())
      expect(view.getByTestId("tasks-hub-content-t1-title")).toHaveTextContent(
        "Rendre le TP",
      )
      expect(
        view.getByTestId("tasks-hub-content-t1-subtitle"),
      ).toHaveTextContent("TD Bases de données")
      expect(view.getByTestId("tasks-hub-when-t1")).toHaveTextContent("13:30")
      // An overdue task shows its past day in the destructive tone.
      const overdueWhen = view.getByTestId("tasks-hub-when-t2")
      expect(overdueWhen).toHaveTextContent("Thu 10")
      expect(overdueWhen).toHaveStyle({ color: Colors.light.destructive })
      expect(view.getByTestId("tasks-hub-when-t3")).toHaveTextContent("Fri 18")

      const check = view.getByTestId("tasks-hub-check-t1")
      expect(check.props.accessibilityRole).toBe("checkbox")
      expect(check.props.accessibilityState).toEqual({ checked: false })
      expect(check.props.accessibilityLabel).toBe("Rendre le TP")

      const link = view.getByTestId("tasks-hub-owner-t1")
      expect(link.props.accessibilityRole).toBe("link")
      expect(link.props.accessibilityLabel).toBe(
        "Class: TD Bases de données, 13:30",
      )
      await fireEvent.press(link)
      expect(mockPush).toHaveBeenCalledWith("/event-details/td-bdd")
    })

    it("draws an exam as a milestone row with a spoken countdown", async () => {
      const view = await renderHub(populated())
      expect(
        view.getByTestId("tasks-hub-exam-partiel-title"),
      ).toHaveTextContent("Partiel BDD")
      expect(
        view.getByTestId("tasks-hub-exam-partiel-subtitle"),
      ).toHaveTextContent("Exam, Thu 17 at 08:30, Hall C")
      expect(
        view.getByTestId("tasks-hub-exam-countdown-partiel-label", {
          includeHiddenElements: true,
        }),
      ).toHaveTextContent("D-3")
      // The class color reads on the white card, so the glyph keeps it.
      expect(
        view.getByTestId("tasks-hub-exam-glyph-partiel", {
          includeHiddenElements: true,
        }).props.tintColor,
      ).toBe("#1E5EFF")

      const row = view.getByTestId("tasks-hub-exam-partiel")
      expect(row.props.accessibilityRole).toBe("link")
      expect(row.props.accessibilityLabel).toBe(
        "Partiel BDD, Exam, Thu 17 at 08:30, Hall C, In 3 days",
      )
      await fireEvent.press(row)
      expect(mockPush).toHaveBeenCalledWith("/event-details/partiel")
    })

    it("speaks French countdowns and labels", async () => {
      await i18n.changeLanguage("fr")
      const view = await renderHub(populated())
      expect(
        view.getByTestId("tasks-hub-exam-countdown-partiel-label", {
          includeHiddenElements: true,
        }),
      ).toHaveTextContent("J-3")
      expect(
        view.getByTestId("tasks-hub-exam-partiel").props.accessibilityLabel,
      ).toBe("Partiel BDD, Examen, Jeu 17 à 08:30, Hall C, Dans 3 jours")
    })

    it("steps a pale class color to its accessible hue accent instead of grey", async () => {
      const pale = { ...todayTask, owner: { ...bdd, color: "#FFF3B0" } }
      const view = await renderHub(hub([pale], [examOf(partiel)]))
      expect(
        view.getByTestId("tasks-hub-check-icon-t1", {
          includeHiddenElements: true,
        }).props.tintColor,
      ).toBe(
        readableClassAccent(
          "#FFF3B0",
          "light",
          Colors.light.surfaceGrouped,
          Colors.light.outline,
        ),
      )
    })

    it("filters the stream with the segmented control, All first", async () => {
      const view = await renderHub(populated())
      const tasksSegment = view.getByTestId("tasks-hub-filter-tasks")
      expect(
        view.getByTestId("tasks-hub-filter-all").props.accessibilityState,
      ).toEqual({ selected: true })
      expect(tasksSegment).toHaveTextContent("Tasks 3")
      expect(view.getByTestId("tasks-hub-filter-exams")).toHaveTextContent(
        "Exams 1",
      )

      await fireEvent.press(view.getByTestId("tasks-hub-filter-exams"))
      expect(sectionKeys(view)).toEqual([])
      expect(view.getByTestId("tasks-hub-exams")).toBeTruthy()
      expect(view.getByTestId("tasks-hub-exam-partiel")).toBeTruthy()
      expect(view.queryByTestId("tasks-hub-owner-t3")).toBeNull()
      // Completed tasks are not exams.
      expect(view.queryByTestId("tasks-hub-completed-toggle")).toBeNull()

      await fireEvent.press(view.getByTestId("tasks-hub-filter-tasks"))
      expect(view.queryByTestId("tasks-hub-exams")).toBeNull()
      expect(sectionKeys(view)).toEqual([
        "tasks-hub-bucket-overdue",
        "tasks-hub-bucket-today",
        "tasks-hub-bucket-thisWeek",
      ])
      expect(view.queryByTestId("tasks-hub-exam-partiel")).toBeNull()
      expect(view.getByTestId("tasks-hub-completed-toggle")).toBeTruthy()

      await fireEvent.press(view.getByTestId("tasks-hub-filter-all"))
      expect(view.getByTestId("tasks-hub-exam-partiel")).toBeTruthy()
      expect(view.getByTestId("tasks-hub-owner-t3")).toBeTruthy()
    })

    it("folds completed tasks into one row at the end that expands in place", async () => {
      const view = await renderHub(populated())
      const toggle = view.getByTestId("tasks-hub-completed-toggle")
      expect(toggle).toHaveTextContent(/^Completed/u)
      expect(toggle.props.accessibilityValue).toEqual({ text: "1" })
      expect(view.queryByTestId("tasks-hub-check-t4")).toBeNull()

      await fireEvent.press(toggle)
      const check = view.getByTestId("tasks-hub-check-t4")
      expect(check.props.accessibilityState).toEqual({ checked: true })
      expect(view.getByTestId("tasks-hub-content-t4-title")).toHaveStyle({
        textDecorationLine: "line-through",
      })
    })
  })

  it("State B: no filter, and the missing exams are one quiet footnote", async () => {
    const view = await renderHub(hub([todayTask, labTask]))
    expect(view.queryByTestId("tasks-hub-filter")).toBeNull()
    expect(view.getByTestId("tasks-hub-no-exams")).toHaveTextContent(
      "No exams in the next 30 days",
    )
    expect(sectionKeys(view)).toEqual([
      "tasks-hub-bucket-today",
      "tasks-hub-bucket-thisWeek",
    ])
    expect(view.queryByTestId("tasks-hub-add-inline")).toBeNull()
  })

  it("State C: exams lead, with a separate Tasks Add row and no second empty state", async () => {
    const view = await renderHub(hub([], [examOf(partiel)]))
    expect(view.queryByTestId("tasks-hub-filter")).toBeNull()
    expect(view.queryByTestId("tasks-hub-empty")).toBeNull()
    expect(sectionKeys(view)).toEqual([])
    const examsCard = view.getByTestId("tasks-hub-exams-card")
    expect(within(examsCard).getByTestId("tasks-hub-exam-partiel")).toBeTruthy()
    const tasksCard = view.getByTestId("tasks-hub-empty-tasks-card")
    const add = within(tasksCard).getByTestId("tasks-hub-add-inline")
    expect(add).toHaveTextContent("Add a task to a class")
    expect(add.props.accessibilityRole).toBe("button")

    await fireEvent.press(add)
    expect(mockPush).toHaveBeenCalledWith("/task-add")
  })

  it("State C′: one neutral line above the Completed row, exams in place", async () => {
    const view = await renderHub(hub([doneTask], [examOf(partiel)]))
    expect(view.getByTestId("tasks-hub-no-open")).toHaveTextContent(
      "No open tasks",
    )
    expect(view.queryByText("All done, nice work!")).toBeNull()
    expect(view.getByTestId("tasks-hub-exam-partiel")).toBeTruthy()
    expect(view.getByTestId("tasks-hub-completed-toggle")).toBeTruthy()
    // Both kinds exist, so the filter is there; under Exams the line goes.
    await fireEvent.press(view.getByTestId("tasks-hub-filter-exams"))
    expect(view.queryByTestId("tasks-hub-no-open")).toBeNull()
  })

  it("draws the rows of a title as one card, rounded at its two ends", async () => {
    const rows = ["w1", "w2", "w3"].map((id, order) => ({
      item: checklistItem(id, "lab", { order }),
      owner: lab,
    }))
    const view = await renderHub(hub([todayTask, ...rows]))
    const corners = (id: string) => {
      const style = StyleSheet.flatten(
        view.getByTestId(`tasks-hub-task-${id}`).props.style,
      )
      return [style.borderTopLeftRadius, style.borderBottomLeftRadius].map(
        (radius) => radius !== 0,
      )
    }
    const divided = (id: string) =>
      view.queryByTestId(`tasks-hub-task-${id}-separator`, {
        includeHiddenElements: true,
      }) !== null
    expect(["t1", "w1", "w2", "w3"].map(corners)).toEqual([
      [true, true],
      [true, false],
      [false, false],
      [false, true],
    ])
    expect(["t1", "w1", "w2", "w3"].map(divided)).toEqual([
      false,
      true,
      true,
      false,
    ])
  })

  it("keeps the same scroll view from loading to the tasks", async () => {
    const view = await renderHub(hub([], [], false))
    const scroll = view.getByTestId("tasks-hub-scroll")
    for (const next of [hub([]), hub([todayTask])]) {
      mockUseTasksHub.mockReturnValue(next)
      await view.rerender(<TasksHubScreen />)
      expect(view.getByTestId("tasks-hub-scroll")).toBe(scroll)
    }
    expect(view.getByTestId("tasks-hub-task-t1")).toBeTruthy()
  })

  it("opens on the first rows of a very long list, not on all of them", async () => {
    const view = await renderHub(
      hub(
        Array.from({ length: 700 }, (_, i) => ({
          item: checklistItem(`n${i}`, "lab", { order: i }),
          owner: lab,
        })),
      ),
    )
    const drawn = tasksUnder(view, "tasks-hub-bucket-thisWeek")
    expect(
      view.getByTestId("tasks-hub-bucket-thisWeek-count"),
    ).toHaveTextContent("700")
    expect(drawn.length).toBeGreaterThan(10)
    expect(drawn.length).toBeLessThan(30)
  })

  describe("a long Overdue backlog", () => {
    // One overdue task per past class, `days` days before NOW (newest first
    // = smallest `days`), plus one task due today that must stay reachable.
    function overdueBacklogTask(days: number): HubTask {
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
    const backlog = (count: number) =>
      // Shuffled on purpose: the bucket orders by recency, not input order.
      Array.from({ length: count }, (_, i) =>
        overdueBacklogTask(i + 1),
      ).reverse()
    const overdueIds = (view: Awaited<ReturnType<typeof renderHub>>) =>
      tasksUnder(view, "tasks-hub-bucket-overdue")

    it("lists five or fewer overdue tasks directly, with no expander", async () => {
      const view = await renderHub(hub([...backlog(5), todayTask]))
      expect(overdueIds(view)).toEqual(
        [1, 2, 3, 4, 5].map((d) => `tasks-hub-task-o${d}`),
      )
      expect(view.queryByTestId("tasks-hub-overdue-toggle")).toBeNull()
      expect(view.getByTestId("tasks-hub-task-t1")).toBeTruthy()
    })

    it("shows the five most recent, then reveals and folds the rest", async () => {
      const view = await renderHub(hub([...backlog(12), todayTask]))
      expect(overdueIds(view)).toEqual(
        [1, 2, 3, 4, 5].map((d) => `tasks-hub-task-o${d}`),
      )
      expect(
        view.getByTestId("tasks-hub-bucket-overdue-count"),
      ).toHaveTextContent("12")
      // Today is not buried under the backlog.
      expect(view.getByTestId("tasks-hub-task-t1")).toBeTruthy()

      const toggle = () => view.getByTestId("tasks-hub-overdue-toggle")
      expect(toggle()).toHaveTextContent("Show 7 more overdue tasks")
      await fireEvent.press(toggle())
      expect(haptics.selection).toHaveBeenCalled()
      expect(overdueIds(view)).toHaveLength(12)
      expect(toggle()).toHaveTextContent("Show fewer overdue tasks")
      await fireEvent.press(toggle())
      expect(overdueIds(view)).toHaveLength(5)
    })

    it("counts the hidden tasks in French, singular and plural", async () => {
      await i18n.changeLanguage("fr")
      const one = await renderHub(hub(backlog(6)))
      expect(one.getByTestId("tasks-hub-overdue-toggle")).toHaveTextContent(
        "Afficher 1 autre tâche en retard",
      )
      await cleanup()
      const many = await renderHub(hub(backlog(9)))
      expect(many.getByTestId("tasks-hub-overdue-toggle")).toHaveTextContent(
        "Afficher 4 autres tâches en retard",
      )
    })
  })

  describe("a deleted task whose old id is a name of the list", () => {
    const expectGone = async (
      id: string,
      hubOf: (ids: string[]) => TasksHub,
      toggle?: string,
    ) => {
      const consoleError = jest.spyOn(console, "error").mockReturnValue()
      const view = await renderHub(hubOf(["first", id, "last"]))
      if (toggle) await fireEvent.press(view.getByTestId(toggle))
      expect(view.getByText(`Task ${id}`)).toBeTruthy()

      mockUseTasksHub.mockReturnValue(hubOf(["first", "last"]))
      await view.rerender(<TasksHubScreen />)
      expect(view.getByText("Task last")).toBeTruthy()
      expect(view.queryByText(`Task ${id}`)).toBeNull()
      expect(consoleError).not.toHaveBeenCalled()
      consoleError.mockRestore()
    }
    const lateTask = (uuid: string): HubTask => ({
      item: checklistItem(uuid, "past"),
      owner: past,
    })

    it.each(["header", "footer", "overdue-toggle"])(
      "leaves the late tasks: %s",
      (id) =>
        expectGone(
          id,
          (ids) => hub([...ids, "a1", "a2", "a3", "a4", "a5"].map(lateTask)),
          "tasks-hub-overdue-toggle",
        ),
    )

    it.each(["header", "footer", "completed-toggle"])(
      "leaves the completed tasks: %s",
      (id) =>
        expectGone(
          id,
          (ids) =>
            hub(
              ids.map((uuid) => ({
                item: checklistItem(uuid, "td-bdd", { isChecked: true }),
                owner: bdd,
              })),
            ),
          "tasks-hub-completed-toggle",
        ),
    )

    it.each(["header", "footer"])(
      "leaves the tasks without a class: %s",
      (id) =>
        expectGone(id, (ids) =>
          hub(
            [],
            [],
            true,
            ids.map((uuid) => ({
              item: checklistItem(uuid, "gone"),
              savedClass: null,
            })),
          ),
        ),
    )
  })

  it("ticks a task with haptics and offers Undo", async () => {
    const view = await renderHub(hub([todayTask]))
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
    const view = await renderHub(hub([todayTask]))
    await act(async () => {
      fireEvent.press(view.getByTestId("tasks-hub-check-t1"))
    })
    expect(view.getByTestId("tasks-hub-undo")).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(UNDO_TIMEOUT_MS)
    })
    expect(view.queryByTestId("tasks-hub-undo")).toBeNull()
  })

  it("deletes a task from its swipe action and restores it on Undo", async () => {
    const view = await renderHub(hub([todayTask, labTask]))
    await act(async () => {
      // The swipe-revealed tile stays out of the accessibility tree.
      fireEvent.press(
        view.getByTestId("tasks-hub-swipe-t1-delete", {
          includeHiddenElements: true,
        }),
      )
    })
    expect(haptics.impactMedium).toHaveBeenCalled()
    expect(removeTask).toHaveBeenCalledWith("t1")
    expect(view.getByText("Task deleted")).toBeTruthy()

    await act(async () => {
      fireEvent.press(view.getByText("Undo"))
    })
    expect(undoEdit).toHaveBeenCalledWith(EDITS)
    expect(setChecked).not.toHaveBeenCalled()
    expect(view.queryByTestId("tasks-hub-undo")).toBeNull()
  })

  describe("tasks without a class", () => {
    const lost = (
      uuid: string,
      savedClass: TaskWithoutClass["savedClass"],
      overrides: Partial<HubTask["item"]> = {},
    ): TaskWithoutClass => ({
      item: checklistItem(uuid, "gone", overrides),
      savedClass,
    })
    const named = lost(
      "lost-1",
      {
        uid: "gone",
        title: "TD Algèbre",
        titleKey: normalizeSubjectKey("TD Algèbre"),
        start: "2026-12-17T07:30:00Z",
        end: "2026-12-17T09:30:00Z",
        location: "A1",
        calendarId: "cal-1",
        hadTwin: false,
      },
      { content: "Rendre le devoir" },
    )
    const nameless = lost("lost-2", null, { content: "  " })

    it("lists them last, with the name and the date the class had", async () => {
      await i18n.changeLanguage("fr")
      const view = await renderHub(
        hub([todayTask], [], true, [nameless, named]),
      )
      expect(
        view.getByTestId("tasks-hub-without-class-title"),
      ).toHaveTextContent("Tâches sans cours")
      expect(tasksUnder(view, "tasks-hub-without-class")).toEqual([
        "tasks-hub-task-lost-1",
        "tasks-hub-task-lost-2",
      ])
      expect(
        view.getByTestId("tasks-hub-content-lost-1-subtitle"),
      ).toHaveTextContent("TD Algèbre, Jeu 17 déc. à 08:30")
      // One saved by an older version: only its id is known, and it had no text.
      expect(view.getByText("Tâche sans texte")).toBeTruthy()
      expect(view.queryByTestId("tasks-hub-content-lost-2-subtitle")).toBeNull()
    })

    it("shows them when nothing else is there", async () => {
      const view = await renderHub(hub([], [], true, [named]))
      expect(view.queryByTestId("tasks-hub-empty")).toBeNull()
      expect(view.getByTestId("tasks-hub-task-lost-1")).toBeTruthy()
    })

    it("opens the sheet that edits or attaches the task", async () => {
      const view = await renderHub(hub([], [], true, [named]))
      for (const id of ["tasks-hub-edit-lost-1", "tasks-hub-attach-lost-1"]) {
        mockPush.mockClear()
        await fireEvent.press(view.getByTestId(id))
        expect(mockPush).toHaveBeenCalledWith({
          pathname: "/task-add",
          params: { task: "lost-1" },
        })
      }
    })

    it("ticks and deletes them like the others", async () => {
      const view = await renderHub(hub([], [], true, [named]))
      await act(async () => {
        fireEvent.press(view.getByTestId("tasks-hub-check-lost-1"))
      })
      expect(setChecked).toHaveBeenCalledWith("lost-1", true)
      await act(async () => {
        fireEvent(
          view.getByTestId("tasks-hub-edit-lost-1"),
          "accessibilityAction",
          { nativeEvent: { actionName: "delete" } },
        )
      })
      expect(removeTask).toHaveBeenCalledWith("lost-1")
    })

    it("offers to undo once the sheet attached one", async () => {
      const view = await renderHub(hub([], [], true, [named]))
      await act(async () => {
        announceAttachedTask({ uuid: "lost-1", undo: EDITS })
      })
      expect(view.getByText("Task attached")).toBeTruthy()
      await act(async () => {
        fireEvent.press(view.getByText("Undo"))
      })
      expect(undoEdit).toHaveBeenCalledWith(EDITS)
      expect(view.queryByTestId("tasks-hub-undo")).toBeNull()
    })
  })

  describe("exams without a class", () => {
    const REMOVE = "tasks-hub-lost-exam-remove-lost"
    beforeEach(() =>
      setLostExams([
        {
          key: "lost",
          savedClass: {
            title: " Physique TD ",
            start: "2026-12-17T07:30:00Z",
            end: "2026-12-17T09:30:00Z",
          },
        },
      ]),
    )

    it("are the page when nothing else is there, with the way to add a task", async () => {
      const view = await renderHub(hub([]))
      expect(view.queryByTestId("tasks-hub-empty")).toBeNull()
      expect(view.queryByTestId("tasks-hub-no-exams")).toBeNull()
      expect(view.getByTestId("tasks-hub-add-inline")).toBeTruthy()
      expect(view.getByText("Exams without a class")).toBeTruthy()
      expect(view.getByText("Physique TD")).toBeTruthy()
      expect(view.getByText("Was planned: Thu 17 Dec at 08:30")).toBeTruthy()
    })

    it("come right after the upcoming exams, without a countdown or a link", async () => {
      const view = await renderHub(hub([todayTask], [examOf(partiel)]))
      expect(
        view
          .getAllByTestId(
            /^tasks-hub-(exams|exams-without-class|bucket-today-title)$/u,
          )
          .map((group) => group.props.testID as string),
      ).toEqual([
        "tasks-hub-exams",
        "tasks-hub-exams-without-class",
        "tasks-hub-bucket-today-title",
      ])
      const group = within(view.getByTestId("tasks-hub-exams-without-class"))
      expect(group.queryAllByRole("link")).toEqual([])
      expect(group.queryByTestId(/countdown/u)).toBeNull()
      expect(
        group.getAllByRole("button").map((node) => node.props.testID as string),
      ).toEqual([REMOVE])
    })

    it("show under All and Exams, not under Tasks", async () => {
      const view = await renderHub(hub([todayTask]))
      const group = () => view.queryByTestId("tasks-hub-exams-without-class")
      expect(group()).not.toBeNull()
      expect(view.getByText("Exams 1")).toBeTruthy()
      await fireEvent.press(view.getByTestId("tasks-hub-filter-tasks"))
      expect(group()).toBeNull()
      await fireEvent.press(view.getByTestId("tasks-hub-filter-exams"))
      expect(group()).not.toBeNull()
    })

    it("leave with the button, and come back with the undo", async () => {
      await i18n.changeLanguage("fr")
      const view = await renderHub(hub([]))
      const button = view.getByTestId(REMOVE)
      expect(button).toHaveTextContent("Retirer")
      expect(button).toHaveAccessibleName("Retirer Physique TD des examens")
      await fireEvent.press(button)
      expect(view.queryByText("Physique TD")).toBeNull()
      expect(view.getByTestId("tasks-hub-empty")).toBeTruthy()
      expect(view.getByText("Retiré des examens")).toBeTruthy()

      await fireEvent.press(view.getByText("Annuler"))
      expect(view.getByText("Physique TD")).toBeTruthy()
      expect(view.queryByTestId("tasks-hub-undo")).toBeNull()
    })
  })

  it("offers Delete to assistive tech on the row itself", async () => {
    const view = await renderHub(hub([todayTask]))
    const link = view.getByTestId("tasks-hub-owner-t1")
    expect(link.props.accessibilityActions).toEqual([
      { name: "delete", label: "Delete" },
    ])
    await act(async () => {
      link.props.onAccessibilityAction({
        nativeEvent: { actionName: "delete" },
      })
    })
    expect(removeTask).toHaveBeenCalledWith("t1")
  })

  it("plays an error haptic and shows the notice when a write fails", async () => {
    setChecked.mockResolvedValue(false)
    const view = await renderHub(hub([todayTask]))
    await act(async () => {
      fireEvent.press(view.getByTestId("tasks-hub-check-t1"))
    })
    expect(haptics.error).toHaveBeenCalled()
    expect(view.queryByTestId("tasks-hub-undo")).toBeNull()

    mockUseTaskActions.mockReturnValue({
      setChecked,
      addTask: jest.fn(),
      removeTask,
      undoEdit,
      failed: true,
    })
    await view.rerender(<TasksHubScreen />)
    expect(
      view.getByText("The task couldn’t be saved. Try again."),
    ).toBeTruthy()
  })

  describe("on Android", () => {
    usePlatform("android")

    it("adds through the extended FAB, which steps aside while Undo shows", async () => {
      const view = await renderHub(hub([todayTask]))
      const fab = view.getByTestId("tasks-hub-add")
      expect(fab.props.extended).toBe(true)
      expect(within(fab).getByText("Add task")).toBeTruthy()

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

    it("keeps State D's own button as its one Add action", async () => {
      const view = await renderHub(hub([]))
      expect(view.getByTestId("tasks-hub-empty-add")).toBeTruthy()
      expect(view.queryByTestId("tasks-hub-add")).toBeNull()
      expect(view.getByTestId("tasks-hub-scroll").props.overScrollMode).toBe(
        "never",
      )
    })

    it("renders the filter as Material segmented buttons", async () => {
      const view = await renderHub(hub([todayTask], [examOf(partiel)]))
      const segment = view.getByTestId("tasks-hub-filter-exams")
      expect(segment.props.accessibilityRole).toBe("radio")
      await fireEvent.press(segment)
      expect(view.queryByTestId("tasks-hub-owner-t1")).toBeNull()
    })
  })

  describe("exam overrides & ignored exams recovery", () => {
    it("dismisses a single auto-detected exam with Undo", async () => {
      const view = await renderHub(hub([todayTask], [examOf(partiel)]))
      await act(async () => {
        fireEvent(
          view.getByTestId("tasks-hub-exam-partiel"),
          "accessibilityAction",
          {
            nativeEvent: { actionName: "dismiss" },
          },
        )
      })
      expect(getExams().dismissedUids).toEqual(["partiel"])
      expect(view.getByText("Removed from exams")).toBeTruthy()

      await act(async () => {
        fireEvent.press(view.getByText("Undo"))
      })
      expect(getExams().dismissedUids).toEqual([])
    })

    it("prompts occurrence vs all sessions for recurring auto-detected exams", async () => {
      const alert = jest
        .spyOn(Alert, "alert")
        .mockImplementation(() => undefined)
      const view = await renderHub({
        ...hub([todayTask], [examOf(partiel)]),
        examSubjectCounts: new Map([["partiel bdd", 4]]),
      })
      const ask = () =>
        act(async () => {
          fireEvent(
            view.getByTestId("tasks-hub-exam-partiel"),
            "accessibilityAction",
            { nativeEvent: { actionName: "dismiss" } },
          )
        })
      const answer = (index: number) =>
        act(async () => alert.mock.lastCall?.[2]?.[index]?.onPress?.())
      await ask()
      expect(alert).toHaveBeenCalledTimes(1)

      // The alert of the system stays when the screen goes: a late answer does nothing.
      const mark = jest.spyOn(classMarks, "setClassExam")
      await act(async () => mockLeave?.())
      await answer(0)
      await answer(1)
      expect(mark).not.toHaveBeenCalled()
      expect(getExams().dismissedSubjects).toEqual([])

      await ask()
      await answer(1)
      expect(getExams().dismissedSubjects).toEqual(["partiel bdd"])

      // The class as it was shown: a refresh can give its id to another one.
      await ask()
      await answer(0)
      expect(mark).toHaveBeenCalledWith(
        expect.objectContaining({
          uid: "partiel",
          title: partiel.title,
          start: partiel.startsAt.toISOString(),
        }),
        "dismissed",
      )
      mark.mockRestore()
      alert.mockRestore()
    })

    describe("of an event that repeats", () => {
      const DAY = "2026-12-17"
      const practice = (values: Partial<EventSeries> = {}) =>
        timedEvent("basket", `${DAY}T17:30:00Z`, `${DAY}T19:00:00Z`, {
          identity: { source: "personal", uid: "basket", day: DAY },
          userCalendarId: undefined,
          series: inSeries(values),
        })
      const id = dateKey("basket", DAY)
      const date = {
        uid: "basket",
        day: DAY,
        isOnce: false,
        family: "basket",
        startsAt: new Date(`${DAY}T17:30:00Z`),
        zone: ZONE,
      }
      const actionsOf = (view: Awaited<ReturnType<typeof renderHub>>) =>
        view.getByTestId(`tasks-hub-exam-${id}`).props.accessibilityActions as
          | { name: string }[]
          | undefined

      it.each([
        ["manual-occurrence", false, null],
        ["manual-occurrence", true, "dismissed"],
        ["keyword", true, "dismissed"],
      ] as const)(
        "takes the exam (%s, detected: %s) off the date on screen",
        async (source, autoDetected, exam) => {
          const mark = jest.spyOn(classMarks, "setClassExam")
          const view = await renderHub(
            hub([], [{ ...examOf(practice()), source, autoDetected }]),
          )
          await act(async () => {
            fireEvent(
              view.getByTestId(`tasks-hub-exam-${id}`),
              "accessibilityAction",
              { nativeEvent: { actionName: "dismiss" } },
            )
          })
          expect(mark.mock.lastCall).toEqual([date, exam])
          mark.mockRestore()
        },
      )

      it("gives the exam back to its date", async () => {
        const mark = jest.spyOn(classMarks, "setClassExam")
        const view = await renderHub({
          ...hub([]),
          dismissedExams: [
            { ...examOf(practice()), source: "dismissed-occurrence" },
          ],
        })
        await fireEvent.press(
          view.getByTestId("tasks-hub-ignored-exams-toggle"),
        )
        await fireEvent.press(view.getByTestId("tasks-hub-restore-exam-basket"))
        expect(mark.mock.lastCall).toEqual([date, null])
        mark.mockRestore()
      })

      it("leaves the exam of a rule that this version does not know", async () => {
        const known = await renderHub(hub([], [examOf(practice())]))
        expect(actionsOf(known)).toHaveLength(1)
        await cleanup()
        const view = await renderHub(
          hub([], [examOf(practice({ rule: null }))]),
        )
        expect(actionsOf(view) ?? []).toEqual([])
      })
    })

    it("reveals and restores dismissed exams from the Ignored exams drawer", async () => {
      setClassExam("other", "forced")
      const dismissedExam: UpcomingExam = {
        ...examOf(partiel),
        source: "dismissed-occurrence",
      }
      const view = await renderHub({
        ...hub([todayTask], []),
        dismissedExams: [dismissedExam],
      })
      expect(view.getByTestId("tasks-hub-ignored-exams")).toBeTruthy()
      await fireEvent.press(view.getByTestId("tasks-hub-ignored-exams-toggle"))
      await fireEvent.press(view.getByTestId("tasks-hub-restore-exam-partiel"))
      expect(getExams().dismissedUids).toEqual([])
    })

    it("keeps the Ignored exams drawer on the empty page, not while it loads", async () => {
      const ignored = { dismissedExams: [examOf(partiel)] }
      const view = await renderHub({ ...hub([], [], false), ...ignored })
      expect(view.getByTestId("tasks-hub-loading")).toBeTruthy()
      expect(view.queryByTestId("tasks-hub-ignored-exams")).toBeNull()

      mockUseTasksHub.mockReturnValue({ ...hub([]), ...ignored })
      await view.rerender(<TasksHubScreen />)
      expect(view.getByTestId("tasks-hub-empty")).toBeTruthy()
      expect(view.getByTestId("tasks-hub-ignored-exams")).toBeTruthy()
      expect(view.queryByTestId("tasks-hub-no-exams")).toBeNull()
    })
  })

  describe("workspace pane composition", () => {
    it("renders PaneHeader with compact top padding and no Stack.Screen in pane mode", async () => {
      const onClose = jest.fn()
      mockUseTasksHub.mockReturnValue(hub([todayTask], [examOf(partiel)]))
      const view = await render(
        <PaneProvider presentation="pane" role="companion" onClose={onClose}>
          <TasksHubView />
        </PaneProvider>,
      )

      expect(stackToolbarMock.screenOptions).toEqual({})
      const header = view.getByTestId("tasks-hub-pane-header")
      expect(within(header).getByText("Tasks")).toBeTruthy()

      const scrollStyle = StyleSheet.flatten(
        view.getByTestId("tasks-hub-scroll").props.contentContainerStyle,
      )
      expect(scrollStyle.paddingTop).toBe(PageRhythm.contentTop)

      await fireEvent.press(view.getByTestId("tasks-hub-pane-add"))
      expect(mockPush).toHaveBeenCalledWith("/task-add")

      await fireEvent.press(view.getByTestId("tasks-hub-pane-header-close"))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it("routes task and exam taps through workspace navigation in split view", async () => {
      mockWindowWidth = 1024
      mockUseTasksHub.mockReturnValue(hub([todayTask], [examOf(partiel)]))
      let latestState: WorkspaceState | undefined
      function StateProbe() {
        latestState = useWorkspaceState()
        return null
      }

      const view = await render(
        <WorkspaceProvider initialSection="calendar">
          <StateProbe />
          <PaneProvider presentation="pane" role="companion">
            <TasksHubView />
          </PaneProvider>
        </WorkspaceProvider>,
      )

      await fireEvent.press(view.getByTestId("tasks-hub-owner-t1"))
      expect(mockPush).not.toHaveBeenCalled()
      expect(latestState).toMatchObject({
        selectedEventUid: "td-bdd",
        focusedDayKey: "2026-12-14",
        companion: "inspector",
      })

      await fireEvent.press(view.getByTestId("tasks-hub-exam-partiel"))
      expect(mockPush).not.toHaveBeenCalled()
      expect(latestState).toMatchObject({
        selectedEventUid: "partiel",
        focusedDayKey: "2026-12-17",
        companion: "inspector",
      })
    })

    it("offers a Block study time action on upcoming exams in split view only", async () => {
      // Compact phone width keeps the exam row unchanged with no inline button.
      const compact = await renderHub(hub([todayTask], [examOf(partiel)]))
      expect(
        compact.queryByTestId("tasks-hub-exam-block-study-partiel"),
      ).toBeNull()
      await cleanup()

      // Tablet / split-view width surfaces the weekly planning loop CTA.
      mockWindowWidth = 1024
      mockUseTasksHub.mockReturnValue(hub([todayTask], [examOf(partiel)]))
      const split = await render(
        <WorkspaceProvider initialSection="calendar">
          <PaneProvider presentation="pane" role="companion">
            <TasksHubView />
          </PaneProvider>
        </WorkspaceProvider>,
      )

      const blockButton = split.getByTestId(
        "tasks-hub-exam-block-study-partiel",
      )
      expect(blockButton).toHaveTextContent("Block study time")
      expect(blockButton.props.accessibilityRole).toBe("button")
      expect(blockButton.props.accessibilityLabel).toBe(
        "Block study time, Partiel BDD",
      )

      await fireEvent.press(blockButton)
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/personal-event-form",
        params: {
          prefillTitle: "Partiel BDD",
          prefillDay: "2026-12-17",
        },
      })
    })

    describe("on Android", () => {
      usePlatform("android")

      it("hides the FAB in a companion pane while keeping it in a main pane", async () => {
        mockUseTasksHub.mockReturnValue(hub([todayTask]))
        const companion = await render(
          <PaneProvider presentation="pane" role="companion">
            <TasksHubView />
          </PaneProvider>,
        )
        expect(companion.queryByTestId("tasks-hub-add")).toBeNull()
        expect(companion.getByTestId("tasks-hub-pane-add")).toBeTruthy()
        await cleanup()

        const main = await render(
          <PaneProvider presentation="pane" role="main">
            <TasksHubView />
          </PaneProvider>,
        )
        expect(main.getByTestId("tasks-hub-add")).toBeTruthy()
      })
    })
  })
})
