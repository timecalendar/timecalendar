import { useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useAccountScreens } from "@/modules/account/data/accountContext"
import type { Task } from "../../business/tasks"
import type { TaskEditing, TaskPlace } from "../../business/useTaskEditing"
import { type SavedEdit, workspaceActions } from "../../store/calendarStore"
import { TaskRowUI } from "./TaskRowUI"
import { TaskTextForm } from "./TaskTextForm"

export type TaskRowProps = {
  task: Task
  editing: TaskEditing
  place: TaskPlace
  /** Its buttons are gone: the undo of the list takes the focus. */
  onRemoved: (saved: SavedEdit<boolean>) => void
  detail?: ReactNode
  actions?: ReactNode
}

/** One task of a list, whose edits are saved. */
export function TaskRow({
  task,
  editing,
  place,
  onRemoved,
  detail,
  actions,
}: TaskRowProps) {
  const { t } = useTranslation("calendar")
  const account = useAccountScreens()
  const editRef = useRef<HTMLButtonElement>(null)
  const takesFocus = useRef(false)
  // What was pressed, until the saved task comes back. Without it the box goes
  // back and forth, and a screen reader says each of its states.
  const [ticked, setTicked] = useState<{ of: Task; done: boolean } | null>(null)
  const done = ticked?.of === task ? ticked.done : task.done
  const isEdited = editing.edited.some(({ id }) => id === task.id)

  useEffect(() => {
    if (isEdited || !takesFocus.current) return
    takesFocus.current = false
    editRef.current?.focus()
  }, [isEdited])

  const toggle = async (next: boolean) => {
    setTicked({ of: task, done: next })
    if (!(await workspaceActions.setTaskDone(task.id, next))) setTicked(null)
  }

  const remove = async () => {
    const saved = await workspaceActions.removeTask(task.id)
    if (saved) onRemoved(saved)
  }

  return (
    <TaskRowUI
      text={task.text}
      done={done}
      onToggle={(next) => void toggle(next)}
      onEdit={() => editing.start(task, place)}
      onRemove={() => void remove()}
      editRef={editRef}
      detail={
        account ? (
          <>
            {detail}
            <account.AccountItemNotice kind="task" id={task.id} />
          </>
        ) : (
          detail
        )
      }
      actions={actions}
      form={
        isEdited ? (
          <TaskTextForm
            label={t("tasks.textLabel")}
            submitLabel={t("tasks.save")}
            keptText={() => editing.textOf(task.id)}
            onType={(text) => editing.type(task.id, text)}
            onSave={(withKeyboard) => {
              takesFocus.current = withKeyboard
              return editing.save(task.id)
            }}
            onGiveUp={(withKeyboard) => {
              takesFocus.current = withKeyboard
              editing.cancel(task.id)
            }}
          />
        ) : undefined
      }
    />
  )
}
