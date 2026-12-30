import ChecklistRounded from "@mui/icons-material/ChecklistRounded"
import Stack from "@mui/material/Stack"
import { EmptyState } from "@timecalendar/design/components"
import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { asSchoolGives, canCopy } from "../../business/classMarks"
import { buildTaskList, type TaskGroup } from "../../business/taskList"
import type { Task, WorkspaceTasks } from "../../business/tasks"
import type { TaskEditing } from "../../business/useTaskEditing"
import { type SavedEdit, workspaceActions } from "../../store/calendarStore"
import type { WorkspaceEvent } from "../../types"
import { CourseSearchDialog } from "../CourseSearchDialog/CourseSearchDialog"
import { LostTaskDetailUI } from "./LostTaskDetailUI"
import { TaskGroupUI } from "./TaskGroupUI"
import { TaskRow } from "./TaskRow"
import { TaskSectionUI } from "./TaskSectionUI"
import { useLeaveTasks } from "./useLeaveTasks"
import { useTaskUndo } from "./useTaskUndo"

export type TasksSheetBodyProps = {
  tasks: WorkspaceTasks
  /** The classes and events that have tasks, hidden ones too. */
  taskEvents: readonly WorkspaceEvent[]
  /** What the timetable shows: a task can be attached to one of its classes. */
  events: readonly WorkspaceEvent[]
  now: Date
  showCalendarNames: boolean
  editing: TaskEditing
  onOpenEvent: (event: WorkspaceEvent) => void
}

const EMPTY_CLASSES: readonly WorkspaceEvent[] = []
const INITIAL_TASK_BUDGET = 40
const TASK_BATCH_SIZE = 40

/** Every task of the browser: by date, then those that have no class. */
export function TasksSheetBody({
  tasks,
  taskEvents,
  events,
  now,
  showCalendarNames,
  editing,
  onOpenEvent,
}: TasksSheetBodyProps) {
  const { t } = useTranslation("calendar")
  const listRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const [attaching, setAttaching] = useState<Task | null>(null)
  const { upcoming, past, withoutClass } = useMemo(
    () => buildTaskList(taskEvents, tasks, now),
    [taskEvents, tasks, now],
  )
  const totalItems = upcoming.length + past.length + withoutClass.length
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_TASK_BUDGET)
  const hasMore = totalItems > visibleLimit

  useEffect(() => {
    if (!hasMore) return
    const sentinel = sentinelRef.current
    if (!sentinel || typeof IntersectionObserver === "undefined") {
      setVisibleLimit(totalItems)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleLimit((current) =>
            Math.min(totalItems, current + TASK_BATCH_SIZE),
          )
        }
      },
      { rootMargin: "300px" },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMore, totalItems])

  const classes = useMemo(
    () =>
      attaching === null
        ? EMPTY_CLASSES
        : events.filter(
            (event) =>
              event.personalId === undefined && canCopy(asSchoolGives(event)),
          ),
    [attaching, events],
  )

  const visibleUpcoming =
    upcoming.length <= visibleLimit ? upcoming : upcoming.slice(0, visibleLimit)
  const remainingAfterUpcoming = Math.max(
    0,
    visibleLimit - visibleUpcoming.length,
  )
  const visiblePast =
    past.length <= remainingAfterUpcoming
      ? past
      : past.slice(0, remainingAfterUpcoming)
  const remainingAfterPast = Math.max(
    0,
    remainingAfterUpcoming - visiblePast.length,
  )
  const visibleWithoutClass =
    withoutClass.length <= remainingAfterPast
      ? withoutClass
      : withoutClass.slice(0, remainingAfterPast)

  const { offerUndo, undoNotice } = useTaskUndo(listRef)
  useLeaveTasks(editing, "page")

  const onRemoved = (saved: SavedEdit<boolean>) =>
    offerUndo(saved, t("tasks.removed"))
  const attach = async (event: WorkspaceEvent) => {
    if (!attaching) return
    const saved = await workspaceActions.attachTask(attaching.id, event)
    if (saved?.value)
      offerUndo(saved, t("tasks.attached", { title: event.title }))
  }

  const row = (task: Task) => (
    <TaskRow
      key={task.id}
      task={task}
      editing={editing}
      place="page"
      onRemoved={onRemoved}
    />
  )
  const group = (own: TaskGroup) => {
    const { event } = own
    return (
      <TaskGroupUI
        key={own.key}
        group={own}
        onOpen={event ? () => onOpenEvent(event) : undefined}
      >
        {own.tasks.map(row)}
      </TaskGroupUI>
    )
  }

  return (
    <Stack
      ref={listRef}
      tabIndex={-1}
      spacing={5}
      sx={{ pb: 2, outline: "none" }}
    >
      {upcoming.length + past.length + withoutClass.length === 0 && (
        <EmptyState
          size="compact"
          titleComponent="h3"
          icon={<ChecklistRounded />}
          title={t("tasks.empty")}
          description={t("tasks.emptyHint")}
        />
      )}
      {visibleUpcoming.length > 0 && (
        <TaskSectionUI title={t("tasks.upcoming")}>
          {visibleUpcoming.map(group)}
        </TaskSectionUI>
      )}
      {visiblePast.length > 0 && (
        <TaskSectionUI title={t("tasks.past")}>
          {visiblePast.map(group)}
        </TaskSectionUI>
      )}
      {visibleWithoutClass.length > 0 && (
        <TaskSectionUI
          title={t("tasks.withoutClass")}
          hint={t("tasks.withoutClassHint")}
        >
          <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {visibleWithoutClass.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                editing={editing}
                place="page"
                onRemoved={onRemoved}
                detail={
                  <LostTaskDetailUI
                    task={task}
                    onAttach={() => setAttaching(task)}
                  />
                }
              />
            ))}
          </Stack>
        </TaskSectionUI>
      )}
      {hasMore && <div ref={sentinelRef} aria-hidden />}
      <CourseSearchDialog
        open={attaching !== null}
        onClose={() => setAttaching(null)}
        label={t("tasks.chooseClass")}
        events={classes}
        now={now}
        onPick={(event) => void attach(event)}
        showCalendar={showCalendarNames}
      />
      {undoNotice}
    </Stack>
  )
}
