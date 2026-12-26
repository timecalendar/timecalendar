import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import { useAccountScreens } from "@/modules/account/data/accountContext"

export type RemoveCalendarSheetUIProps = {
  open: boolean
  /** The calendar's name (kept while the sheet animates out). */
  name: string
  /** The tasks on its classes, which no other calendar shows. */
  taskCount?: number
  onCancel: () => void
  onConfirm: () => void
  /** Offered to a student with an account. Absent when it is hidden already. */
  onHide?: () => void
}

/** Confirms removing a calendar from this browser. */
export function RemoveCalendarSheetUI({
  open,
  name,
  taskCount = 0,
  onCancel,
  onConfirm,
  onHide,
}: RemoveCalendarSheetUIProps) {
  const { t } = useTranslation("calendar")
  const account = useAccountScreens()
  const sheet = (
    <ResponsiveSheet
      open={open}
      onClose={onCancel}
      title={t("calendarList.removeSheet.title")}
      width={420}
      actions={
        <SheetAnswers
          cancel={
            <AppButton variant="text" onClick={onCancel}>
              {t("calendarList.removeSheet.cancel")}
            </AppButton>
          }
        >
          <AppButton
            color="error"
            startIcon={<DeleteOutlineRounded />}
            onClick={onConfirm}
          >
            {t("calendarList.removeSheet.confirm")}
          </AppButton>
        </SheetAnswers>
      }
    >
      <Typography sx={{ color: "text.secondary" }}>
        {t("calendarList.removeSheet.body", { name })}
        {taskCount > 0 && ` ${t("tasks.ofCalendar", { count: taskCount })}`}
      </Typography>
    </ResponsiveSheet>
  )
  if (!account) return sheet
  return (
    <account.AccountRemoveCalendarSheet
      open={open}
      name={name}
      taskCount={taskCount}
      onHide={onHide}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {sheet}
    </account.AccountRemoveCalendarSheet>
  )
}
