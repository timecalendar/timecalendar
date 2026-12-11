import { cleanup, render } from "@testing-library/react-native"

import {
  groupTasks,
  type TasksHub,
  type TasksSummary,
  useTasksHub,
} from "@/features/tasks-hub/data"
import i18n from "@/i18n"
import { timedEvent } from "@/test-support/tasks-hub-fixtures"

import { TasksHubSummaryCard } from "./tasks-hub-summary-card"

jest.mock("@/features/tasks-hub/data", () => ({
  ...jest.requireActual("@/features/tasks-hub/data"),
  useTasksHub: jest.fn(),
}))
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))

const mockUseTasksHub = useTasksHub as jest.Mock
const NOW = new Date("2026-12-14T09:00:00Z")

function hub(summary: TasksSummary, ready = true): TasksHub {
  return {
    ready,
    now: NOW,
    zone: "Europe/Paris",
    groups: groupTasks([], NOW, "Europe/Paris"),
    exams: [],
    pickerEvents: [],
    summary,
  }
}

beforeEach(async () => {
  await i18n.changeLanguage("en")
})

afterEach(async () => {
  await cleanup()
})

describe("TasksHubSummaryCard", () => {
  it("summarizes open and overdue tasks and the next exam", async () => {
    const exam = timedEvent(
      "p",
      "2026-12-17T07:30:00Z",
      "2026-12-17T09:30:00Z",
      {
        title: "Partiel BDD",
      },
    )
    mockUseTasksHub.mockReturnValue(
      hub({
        overdue: 2,
        today: 1,
        open: 5,
        nextExam: { event: exam, countdown: { kind: "days", days: 3 } },
      }),
    )
    const view = await render(<TasksHubSummaryCard title="Planning" />)
    expect(view.getByText("Tasks & exams")).toBeTruthy()
    expect(view.getByText("5 tasks to do · 2 overdue")).toBeTruthy()
    expect(view.getByText("D-3 · Partiel BDD")).toBeTruthy()
    expect(view.getByText("Planning")).toBeTruthy()
  })

  it("reads calmly when nothing is pending", async () => {
    mockUseTasksHub.mockReturnValue(
      hub({ overdue: 0, today: 0, open: 0, nextExam: undefined }),
    )
    const view = await render(<TasksHubSummaryCard />)
    expect(view.getByText("Nothing to do")).toBeTruthy()
    expect(view.queryByText("Overdue")).toBeNull()
  })

  it("holds the counts back until the hub is ready", async () => {
    mockUseTasksHub.mockReturnValue(
      hub({ overdue: 0, today: 0, open: 0, nextExam: undefined }, false),
    )
    const view = await render(<TasksHubSummaryCard />)
    expect(view.queryByText("Nothing to do")).toBeNull()
  })
})
