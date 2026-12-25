import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { usePageVisit } from "@/lib/pageVisit"
import { useToast } from "@/lib/useToast"
import { useSavedMessage } from "../../business/useSavedMessage"
import type { TaskEditing, TaskPlace } from "../../business/useTaskEditing"

/** Saves what is still being typed when a list of tasks goes away. */
export function useLeaveTasks(editing: TaskEditing, place: TaskPlace) {
  const { t } = useTranslation("calendar")
  const visit = usePageVisit()
  const toast = useToast()
  const savedMessage = useSavedMessage()

  const leave = async () => {
    // The calendar behind may be another person's by now.
    if (visit.isOver) return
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
