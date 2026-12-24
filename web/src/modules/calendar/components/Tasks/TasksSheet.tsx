import { ResponsiveSheet } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"
import { TasksSheetBody, type TasksSheetBodyProps } from "./TasksSheetBody"

export type TasksSheetProps = TasksSheetBodyProps & {
  open: boolean
  onClose: () => void
}

/** The page of every task, by date. */
export function TasksSheet({ open, onClose, ...body }: TasksSheetProps) {
  const { t } = useTranslation("calendar")
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      width={560}
      title={t("tasks.title")}
    >
      <TasksSheetBody {...body} />
    </ResponsiveSheet>
  )
}
