import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { useSavedMessage } from "../../business/useSavedMessage"
import type { TaskEditing, TaskPlace } from "../../business/useTaskEditing"

/** Saves what is still being typed when a list of tasks goes away. */
export function useLeaveTasks(editing: TaskEditing, place: TaskPlace) {
  const { t } = useTranslation("calendar")
  const savedMessage = useSavedMessage()

  const leave = async () => {
    const { added, hasTooLong } = await editing.leave(place)
    if (hasTooLong) toast.error(t("tasks.tooLongKept"))
    if (added)
      toast.success(savedMessage(t("tasks.added")), {
        action: { label: t("tasks.undo"), onClick: () => void added.undo() },
      })
  }
  const latest = useRef(leave)
  useEffect(() => {
    latest.current = leave
  })
  useEffect(() => () => void latest.current(), [])
}
