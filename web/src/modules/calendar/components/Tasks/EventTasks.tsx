import AddRounded from "@mui/icons-material/AddRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { visuallyHidden } from "@mui/utils"
import { taskCountOf } from "@timecalendar/client-core/tasks"
import { AppButton } from "@timecalendar/design/components"
import { useEffect, useId, useRef, useState } from "react"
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

const ownerOf = ({ owner }: Task) =>
  "personalEvent" in owner ? owner.personalEvent : undefined

/** The tasks of a class or an event, in its details. */
export function EventTasks({ event, tasks, editing }: EventTasksProps) {
  const { t } = useTranslation("calendar")
  const titleId = useId()
  const sectionRef = useRef<HTMLElement>(null)
  /** What a screen reader hears after an edit, once it is saved. */
  const [said, setSaid] = useState({ rank: 0, text: "" })
  const say = (text: string) =>
    setSaid(({ rank }) => ({ rank: rank + 1, text }))
  const count = taskCountOf(tasks)
  const { repeat } = event
  // A task on a date of a series gives it an event of its own, and an event with a rule
  // that this version does not know has no such dates.
  const canAdd = repeat
    ? repeat.isOwn || repeat.rule !== null
    : event.personalId !== undefined || canCopy(asSchoolGives(event))

  // Without a task there is one quiet button, which opens the field. A text that
  // was kept opens it too, and it then stays, also when the text is erased.
  const [newField, setNewField] = useState<"closed" | "kept" | "asked">(
    "closed",
  )
  if (newField === "closed" && editing.newTextOf(event) !== "")
    setNewField("kept")
  // The event got such a rule while the student typed: what was typed stays there.
  const hasField = canAdd || (repeat !== undefined && newField !== "closed")
  const isEmpty = canAdd && newField === "closed" && tasks.length === 0
  const hasNothing = repeat !== undefined && !hasField && tasks.length === 0

  const { offerUndo, undoNotice } = useTaskUndo(sectionRef)
  // A first task, or an edit of the series, can give the open date another id.
  const shown = useRef(event)
  useEffect(() => {
    if (shown.current !== event) editing.follow(shown.current, event)
    shown.current = event
    editing.resume(event, tasks)
  }, [editing, event, tasks])
  useLeaveTasks(editing, event)

  const move = async (task: Task, direction: "down" | "up") => {
    const target = { ...event, personalId: ownerOf(task) }
    const saved = await workspaceActions.moveTask(target, task.id, direction)
    if (saved?.value)
      say(t("tasks.moved", { text: shortText(task.text), ...saved.value }))
  }
  /**
   * The first date of a series can be a changed one, which shows the tasks of both. A
   * task has a place among those of its own event only.
   */
  const placeOf = (task: Task) => {
    const list = tasks.filter((other) => ownerOf(other) === ownerOf(task))
    return { rank: list.indexOf(task), count: list.length }
  }

  return (
    <Box
      component="section"
      ref={sectionRef}
      aria-labelledby={hasNothing ? undefined : titleId}
      tabIndex={-1}
      // What there is to do, apart from the facts. The button has space of its own.
      sx={{
        outline: "none",
        ...(!hasNothing && {
          borderTop: "1px solid",
          borderColor: "border.strong",
          ...(isEmpty ? { pt: 1.5, mb: -1.5 } : { pt: 4 }),
        }),
      }}
    >
      {!hasNothing && (
        <Stack
          direction="row"
          spacing={2}
          sx={isEmpty ? visuallyHidden : { alignItems: "baseline" }}
        >
          <Typography id={titleId} component="h3" variant="subtitle2">
            {t(repeat ? "tasks.ofEvent" : "tasks.title")}
          </Typography>
          {count && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              <TaskCountUI count={count} />
            </Typography>
          )}
        </Stack>
      )}
      {tasks.length > 0 && (
        <Box
          component="ul"
          aria-labelledby={titleId}
          sx={{ listStyle: "none", m: 0, mt: 1, p: 0 }}
        >
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              editing={editing}
              place={event}
              onRemoved={(saved) => offerUndo(saved, t("tasks.removed"))}
              actions={
                <TaskMoveButtonsUI
                  text={task.text}
                  {...placeOf(task)}
                  onMove={(direction) => void move(task, direction)}
                />
              }
            />
          ))}
        </Box>
      )}
      <Box role="status" sx={visuallyHidden}>
        {/* The same words again are new ones. */}
        <span key={said.rank}>{said.text}</span>
      </Box>
      <Box sx={{ mt: isEmpty || hasNothing ? 0 : 2 }}>
        {isEmpty ? (
          <AppButton
            variant="text"
            startIcon={<AddRounded />}
            onClick={() => setNewField("asked")}
            // Its sign and its text are in the columns of the lines above.
            sx={{
              ml: -3,
              gap: 3,
              fontWeight: 500,
              "& .MuiButton-startIcon > *:first-of-type": { fontSize: 20 },
            }}
          >
            {t("tasks.addFirst")}
          </AppButton>
        ) : hasField ? (
          <TaskTextForm
            // Its text was saved without it, before a removal: the field is empty again.
            key={editing.savedAlone}
            autoFocus={newField === "asked" && tasks.length === 0}
            label={t("tasks.new")}
            submitLabel={t("tasks.add")}
            keptText={() => editing.newTextOf(event)}
            onType={(text) => editing.typeNew(event, text)}
            onSave={async () => {
              const saved = await editing.add(event)
              if (saved) say(t("tasks.added"))
              return saved !== null
            }}
          />
        ) : (
          !repeat && (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("tasks.notYet")}
            </Typography>
          )
        )}
      </Box>
      {undoNotice}
    </Box>
  )
}
