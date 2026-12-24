import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { visuallyHidden } from "@mui/utils"
import { taskCountOf } from "@timecalendar/client-core/tasks"
import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { asSchoolGives, canCopy } from "../../business/classMarks"
import type { Task } from "../../business/tasks"
import type { TaskEditing } from "../../business/useTaskEditing"
import { workspaceActions } from "../../store/calendarStore"
import type { WorkspaceEvent } from "../../types"
import { shortText } from "./shortText"
import { TaskCountUI } from "./TaskCountUI"
import { TaskMoveButtonsUI } from "./TaskMoveButtonsUI"
import { TaskRow } from "./TaskRow"
import { TaskTextForm } from "./TaskTextForm"
import { useLeaveTasks } from "./useLeaveTasks"
import { useTaskUndo } from "./useTaskUndo"

export type EventTasksProps = {
  event: WorkspaceEvent
  /** In order. */
  tasks: readonly Task[]
  editing: TaskEditing
}

/** The tasks of a class or an event, in its details. */
export function EventTasks({ event, tasks, editing }: EventTasksProps) {
  const { t } = useTranslation("calendar")
  const titleId = useId()
  const sectionRef = useRef<HTMLElement>(null)
  const [moved, setMoved] = useState<string | null>(null)
  const count = taskCountOf(tasks)
  const canAdd = event.personalId !== undefined || canCopy(asSchoolGives(event))
  const movedRank = tasks.findIndex(({ id }) => id === moved)

  const { offerUndo, undoNotice } = useTaskUndo(sectionRef)
  useLeaveTasks(editing, event)

  const move = (id: string, direction: "down" | "up") => {
    setMoved(id)
    void workspaceActions.moveTask(event, id, direction)
  }

  return (
    <Box
      component="section"
      ref={sectionRef}
      aria-labelledby={titleId}
      tabIndex={-1}
      sx={{ outline: "none" }}
    >
      <Stack direction="row" spacing={2} sx={{ alignItems: "baseline" }}>
        <Typography id={titleId} component="h3" variant="subtitle2">
          {t("tasks.title")}
        </Typography>
        {count && (
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            <TaskCountUI count={count} />
          </Typography>
        )}
      </Stack>
      {tasks.length > 0 && (
        <Box
          component="ul"
          aria-labelledby={titleId}
          sx={{ listStyle: "none", m: 0, mt: 1, p: 0 }}
        >
          {tasks.map((task, rank) => (
            <TaskRow
              key={task.id}
              task={task}
              editing={editing}
              place={event}
              onRemoved={(saved) => offerUndo(saved, t("tasks.removed"))}
              actions={
                <TaskMoveButtonsUI
                  text={task.text}
                  rank={rank}
                  count={tasks.length}
                  onMove={(direction) => move(task.id, direction)}
                />
              }
            />
          ))}
        </Box>
      )}
      <Box role="status" sx={visuallyHidden}>
        {movedRank >= 0 &&
          t("tasks.moved", {
            text: shortText(tasks[movedRank]!.text),
            rank: movedRank + 1,
            total: tasks.length,
          })}
      </Box>
      <Box sx={{ mt: 2 }}>
        {canAdd ? (
          <TaskTextForm
            label={t("tasks.new")}
            submitLabel={t("tasks.add")}
            keptText={() => editing.newTextOf(event)}
            onType={(text) => editing.typeNew(event, text)}
            onSave={async () => (await editing.add(event)) !== null}
          />
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {t("tasks.notYet")}
          </Typography>
        )}
      </Box>
      {undoNotice}
    </Box>
  )
}
