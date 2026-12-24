import {
  countdownFor,
  groupTasks,
  type HubTask,
  type LostExam,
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
  streamState,
} from "./deadline-stream"

// The Tasks & Exams view model: exams live in their own sorted list separate
// from checkable task buckets so checklists can reach zero cleanly; the filter
// narrows to Tasks or Exams, and Overdue keeps its bounded window.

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

const lostExam: LostExam = {
  key: "lost",
  savedClass: { title: "Partiel", start: "2026-12-17T07:30:00Z" },
}

function stream(
  tasks: HubTask[],
  exams: UpcomingExam[],
  overrides: Partial<DeadlineStreamInput> = {},
) {
  return buildDeadlineStream({
    groups: groupTasks(tasks, NOW, ZONE),
    exams,
    examsWithoutClass: [],
    now: NOW,
    zone: ZONE,
    filter: "all",
    showAllOverdue: false,
    ...overrides,
  })
}

const taskIds = (tasks: HubTask[]) => tasks.map((entry) => entry.item.uuid)

describe("buildDeadlineStream", () => {
  it("has the exams whose class is gone under All and Exams only", () => {
    const shown = (filter: DeadlineStreamInput["filter"]) =>
      stream([], [], { filter, examsWithoutClass: [lostExam] })
        .examsWithoutClass
    expect(shown("all")).toEqual([lostExam])
    expect(shown("exams")).toEqual([lostExam])
    expect(shown("tasks")).toEqual([])
  })

  it("separates upcoming exams from checkable task buckets", () => {
    const exams = [exam(nextMonth), exam(wednesday)]
    const tasks = [
      task("t-fri", friday),
      task("t-past", past),
      task("t-today", today),
      task("t-wed", wednesday),
      task("t-jan", nextMonth),
    ]
    const result = stream(tasks, exams)

    expect(result.exams.map((entry) => entry.event.id)).toEqual(["wed", "jan"])
    expect(result.sections.map((section) => section.key)).toEqual([
      "overdue",
      "today",
      "thisWeek",
      "later",
    ])
    expect(taskIds(result.sections[0]?.tasks ?? [])).toEqual(["t-past"])
    expect(taskIds(result.sections[1]?.tasks ?? [])).toEqual(["t-today"])
    expect(taskIds(result.sections[2]?.tasks ?? [])).toEqual(["t-wed", "t-fri"])
    expect(taskIds(result.sections[3]?.tasks ?? [])).toEqual(["t-jan"])
    expect(result.sections[2]?.count).toBe(2)
    expect(result.completed).toEqual([])
  })

  it("keeps running all-day exams in the exams list, never overdue", () => {
    const running = dateOnlyEvent("exam-week", "2026-12-12", "2026-12-16")
    const result = stream([], [exam(running)])
    expect(result.exams.map((entry) => entry.event.id)).toEqual(["exam-week"])
    expect(result.sections).toEqual([])
  })

  it("keeps only tasks under Tasks filter, and the completed row with them", () => {
    const tasks = [task("t-wed", wednesday), task("t-done", today, true)]
    const result = stream(tasks, [exam(friday)], {
      filter: "tasks",
    })
    expect(result.exams).toEqual([])
    expect(
      result.sections.flatMap((section) => taskIds(section.tasks)),
    ).toEqual(["t-wed"])
    expect(result.completed.map((entry) => entry.item.uuid)).toEqual(["t-done"])
  })

  it("keeps only exams under Exams filter, hiding tasks and completed", () => {
    const tasks = [task("t-wed", wednesday), task("t-done", today, true)]
    const result = stream(tasks, [exam(friday)], {
      filter: "exams",
    })
    expect(result.exams.map((entry) => entry.event.id)).toEqual(["fri"])
    expect(result.sections).toEqual([])
    expect(result.completed).toEqual([])
  })

  it("caps Overdue to its bounded window until expanded", () => {
    const overdueTasks = Array.from({ length: 8 }, (_, index) =>
      task(
        `old-${index}`,
        timedEvent(
          `e-${index}`,
          `2026-12-${String(index + 1).padStart(2, "0")}T08:00:00Z`,
          `2026-12-${String(index + 1).padStart(2, "0")}T09:00:00Z`,
        ),
      ),
    )

    const collapsed = stream(overdueTasks, []).sections[0]
    expect(collapsed?.collapsible).toBe(true)
    expect(collapsed?.count).toBe(8)
    expect(collapsed?.hiddenCount).toBe(3)
    expect(taskIds(collapsed?.tasks ?? [])).toEqual([
      "old-7",
      "old-6",
      "old-5",
      "old-4",
      "old-3",
    ])

    const expanded = stream(overdueTasks, [], { showAllOverdue: true })
      .sections[0]
    expect(expanded?.tasks).toHaveLength(8)
  })
})

describe("streamState", () => {
  it("reports empty when nothing exists", () => {
    expect(streamState(groupTasks([], NOW, ZONE), [], [])).toEqual({
      hasTasks: false,
      hasExams: false,
      allDone: false,
      empty: true,
      showFilter: false,
    })
  })

  it("shows the filter only when both tasks and exams exist", () => {
    const withBoth = streamState(
      groupTasks([task("t1", today)], NOW, ZONE),
      [exam(friday)],
      [],
    )
    expect(withBoth.showFilter).toBe(true)

    const onlyExams = streamState(groupTasks([], NOW, ZONE), [exam(friday)], [])
    expect(onlyExams.showFilter).toBe(false)
    expect(onlyExams.hasExams).toBe(true)
    expect(onlyExams.hasTasks).toBe(false)
  })

  it("counts an exam whose class is gone: the page is not empty", () => {
    const alone = streamState(groupTasks([], NOW, ZONE), [], [lostExam])
    expect(alone).toMatchObject({
      empty: false,
      hasExams: true,
      showFilter: false,
    })
    const withTask = groupTasks([task("t1", today)], NOW, ZONE)
    expect(streamState(withTask, [], [lostExam]).showFilter).toBe(true)
  })

  it("detects allDone when every task is checked", () => {
    const done = streamState(
      groupTasks([task("t1", today, true)], NOW, ZONE),
      [],
      [],
    )
    expect(done.allDone).toBe(true)
    expect(done.empty).toBe(false)
  })
})
