import ChecklistRounded from "@mui/icons-material/ChecklistRounded"
import { AppButton } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"

export type TasksButtonUIProps = {
  /** The tasks that are not done yet. */
  count: number
  onOpen: () => void
}

/** Opens the page of the tasks, and says how many are left. */
export function TasksButtonUI({ count, onOpen }: TasksButtonUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <AppButton
      variant="soft"
      size="small"
      fullWidth
      startIcon={<ChecklistRounded />}
      onClick={onOpen}
      sx={{ justifyContent: "flex-start" }}
    >
      {t("tasks.button", { count })}
    </AppButton>
  )
}
