import {
  countdownFor,
  groupTasks,
  type HubTask,
  type UpcomingExam,
} from "@/features/tasks-hub/data"
import {
  checklistItem,
  dateOnlyEvent,
  timedEvent,
} from "@/test-support/tasks-hub-fixtures"

import {
  buildDeadlineStream,
  type DeadlineStreamInput,
  type StreamEntry,
  streamState,
} from "./deadline-stream"

// The ledger view model over the real bucketing: tasks and exams interleave by
// start inside the same buckets, the filter only removes rows, and Overdue
// keeps its bounded window.

const ZONE = "Europe/Paris"
// Monday 14 December 2026, 10:00 in Paris.
const NOW = new Date("2026-12-14T09:00:00Z")

const today = timedEvent(
  "today",
  "2026-12-14T12:30:00Z",
  "2026-12-14T14:00:00Z",
)
const past = timedEvent("past", "2026-12-10T08:00:00Z", "2026-12-10T09:00:00Z")
const wednesday = timedEvent(
  "wed",
  "2026-12-16T08:00:00Z",
  "2026-12-16T10:00:00Z",
)
const friday = timedEvent("fri", "2026-12-18T08:00:00Z", "2026-12-18T10:00:00Z")
const nextMonth = timedEvent(
  "jan",
  "2027-01-06T08:00:00Z",
  "2027-01-06T10:00:00Z",
)

function task(uuid: string, owner: typeof today, isChecked = false): HubTask {
  return { item: checklistItem(uuid, owner.id, { isChecked }), owner }
}

function exam(event: typeof today): UpcomingExam {
  return { event, countdown: countdownFor(event, NOW, ZONE) }
}

function stream(
  tasks: HubTask[],
  exams: UpcomingExam[],
  overrides: Partial<DeadlineStreamInput> = {},
) {
  return buildDeadlineStream({
    groups: groupTasks(tasks, NOW, ZONE),
    exams,
    now: NOW,
    zone: ZONE,
    filter: "all",
    showAllOverdue: false,
    ...overrides,
  })
}

const keys = (entries: StreamEntry[]) => entries.map((entry) => entry.key)

describe("buildDeadlineStream", () => {
  it("interleaves exams with tasks by start, inside the shared buckets", () => {
    const exams = [exam(wednesday), exam(nextMonth)]
    const tasks = [
      task("t-fri", friday),
      task("t-past", past),
      task("t-today", today),
      task("t-wed", wednesday),
      task("t-jan", nextMonth),
    ]
    const { sections, completed } = stream(tasks, exams)

    expect(sections.map((section) => section.key)).toEqual([
      "overdue",
      "today",
      "thisWeek",
      "later",
    ])
    expect(keys(sections[0]?.entries ?? [])).toEqual(["task-t-past"])
    expect(keys(sections[1]?.entries ?? [])).toEqual(["task-t-today"])
    // The exam leads the tasks of its own class, then Friday follows.
    expect(keys(sections[2]?.entries ?? [])).toEqual([
      "exam-wed",
      "task-t-wed",
      "task-t-fri",
    ])
    expect(keys(sections[3]?.entries ?? [])).toEqual(["exam-jan", "task-t-jan"])
    expect(sections[2]?.count).toBe(3)
    expect(completed).toEqual([])
  })

  it("never files an exam as overdue: a running all-day exam stays in Today", () => {
    const running = dateOnlyEvent("exam-week", "2026-12-12", "2026-12-16")
    const { sections } = stream([], [exam(running)])
    expect(sections.map((section) => section.key)).toEqual(["today"])
    expect(keys(sections[0]?.entries ?? [])).toEqual(["exam-exam-week"])
  })

  it("keeps only the tasks under Tasks, and the completed row with them", () => {
    const tasks = [task("t-wed", wednesday), task("t-done", today, true)]
    const { sections, completed } = stream(tasks, [exam(friday)], {
      filter: "tasks",
    })
    expect(sections.flatMap((section) => keys(section.entries))).toEqual([
      "task-t-wed",
    ])
    expect(completed.map((entry) => entry.item.uuid)).toEqual(["t-done"])
  })

  it("keeps only the exams under Exams: no Overdue, no completed tasks", () => {
    const tasks = [
      task("t-past", past),
      task("t-wed", wednesday),
      task("t-done", today, true),
    ]
    const { sections, completed } = stream(tasks, [exam(friday)], {
      filter: "exams",
    })
    expect(sections.map((section) => section.key)).toEqual(["thisWeek"])
    expect(keys(sections[0]?.entries ?? [])).toEqual(["exam-fri"])
    expect(completed).toEqual([])
  })

  it("bounds Overdue to its five most recent tasks until expanded", () => {
    const backlog = Array.from({ length: 8 }, (_, i) => {
      const start = new Date(NOW.getTime() - (i + 1) * 86_400_000 - 7_200_000)
      const owner = timedEvent(
        `old-${i + 1}`,
        start.toISOString(),
        new Date(start.getTime() + 3_600_000).toISOString(),
      )
      return task(`o${i + 1}`, owner)
    })
    const collapsed = stream(backlog, []).sections[0]
    expect(collapsed?.key).toBe("overdue")
    expect(keys(collapsed?.entries ?? [])).toEqual(
      [1, 2, 3, 4, 5].map((n) => `task-o${n}`),
    )
    expect(collapsed).toMatchObject({
      count: 8,
      hiddenCount: 3,
      collapsible: true,
    })

    const expanded = stream(backlog, [], { showAllOverdue: true }).sections[0]
    expect(expanded?.entries).toHaveLength(8)
    expect(expanded).toMatchObject({ hiddenCount: 0, collapsible: true })
  })
})

describe("streamState", () => {
  const groupsOf = (tasks: HubTask[]) => groupTasks(tasks, NOW, ZONE)

  it("reads D when there is nothing at all", () => {
    expect(streamState(groupsOf([]), [])).toEqual({
      hasTasks: false,
      hasExams: false,
      allDone: false,
      empty: true,
      showFilter: false,
    })
  })

  it("shows the filter only when tasks and exams both exist (A)", () => {
    expect(
      streamState(groupsOf([task("t", today)]), [exam(friday)]).showFilter,
    ).toBe(true)
    // B: tasks, no exams.
    expect(streamState(groupsOf([task("t", today)]), []).showFilter).toBe(false)
    // C: exams, no task.
    expect(streamState(groupsOf([]), [exam(friday)]).showFilter).toBe(false)
  })

  it("reads C′ when every task is ticked, and still counts them as tasks", () => {
    const state = streamState(groupsOf([task("t", today, true)]), [])
    expect(state).toMatchObject({ hasTasks: true, allDone: true, empty: false })
  })
})
