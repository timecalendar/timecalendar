import ChecklistRounded from "@mui/icons-material/ChecklistRounded"
import Stack from "@mui/material/Stack"
import { EmptyState } from "@timecalendar/design/components"
import { useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { asSchoolGives, canCopy } from "../../business/classMarks"
import { buildTaskList, type TaskGroup } from "../../business/taskList"
import type { Task, WorkspaceTasks } from "../../business/tasks"
import type { TaskEditing } from "../../business/useTaskEditing"
import {
  type SavedEdit,
  tieActions,
  type WorkspaceActions,
} from "../../store/calendarStore"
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
  const [attaching, setAttaching] = useState<{
    task: Task
    actions: WorkspaceActions
  } | null>(null)
  const { upcoming, past, withoutClass } = useMemo(
    () => buildTaskList(taskEvents, tasks, now),
    [taskEvents, tasks, now],
  )
  const classes = useMemo(
    () =>
      events.filter(
        (event) =>
          event.personalId === undefined && canCopy(asSchoolGives(event)),
      ),
    [events],
  )

  const { offerUndo, undoNotice } = useTaskUndo(listRef)
  useLeaveTasks(editing, "page")

  const onRemoved = (saved: SavedEdit<boolean>) =>
    offerUndo(saved, t("tasks.removed"))
  const attach = async (event: WorkspaceEvent) => {
    if (!attaching) return
    const saved = await attaching.actions.attachTask(attaching.task.id, event)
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
      {upcoming.length > 0 && (
        <TaskSectionUI title={t("tasks.upcoming")}>
          {upcoming.map(group)}
        </TaskSectionUI>
      )}
      {past.length > 0 && (
        <TaskSectionUI title={t("tasks.past")}>{past.map(group)}</TaskSectionUI>
      )}
      {withoutClass.length > 0 && (
        <TaskSectionUI
          title={t("tasks.withoutClass")}
          hint={t("tasks.withoutClassHint")}
        >
          <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {withoutClass.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                editing={editing}
                place="page"
                onRemoved={onRemoved}
                detail={
                  <LostTaskDetailUI
                    task={task}
                    onAttach={() =>
                      setAttaching({ task, actions: tieActions() })
                    }
                  />
                }
              />
            ))}
          </Stack>
        </TaskSectionUI>
      )}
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
