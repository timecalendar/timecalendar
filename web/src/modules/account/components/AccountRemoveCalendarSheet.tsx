import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import { isSignedIn } from "../business/accountState"
import { useAccount } from "../data/accountContext"

export type AccountRemoveCalendarSheetProps = {
  open: boolean
  name: string
  /** Tasks on its classes, which stay in "Tasks without a class" (T14). */
  taskCount?: number
  /** Absent when the calendar is already hidden. */
  onHide?: () => void
  onCancel: () => void
  onConfirm: () => void
  /** The dialog of a browser without an account. */
  children: ReactNode
}

/** Removing a calendar of the account also removes it from the other devices. */
export function AccountRemoveCalendarSheet({
  open,
  name,
  taskCount = 0,
  onHide,
  onCancel,
  onConfirm,
  children,
}: AccountRemoveCalendarSheetProps) {
  const { t } = useTranslation("account")
  const { state } = useAccount()
  if (!isSignedIn(state)) return children
  return (
    <ResponsiveSheet
      open={open}
      onClose={onCancel}
      title={t("removeCalendar.title", { name })}
      width={420}
    >
      <Stack spacing={4}>
        <Typography sx={{ color: "text.secondary" }}>
          {t("removeCalendar.everywhere")}
          {taskCount > 0 &&
            ` ${t("removeCalendar.tasks", { count: taskCount })}`}
        </Typography>
        <SheetAnswers
          cancel={
            <AppButton variant="text" onClick={onCancel}>
              {t("cancel")}
            </AppButton>
          }
        >
          {onHide && (
            <AppButton onClick={onHide}>{t("removeCalendar.hide")}</AppButton>
          )}
          <AppButton
            color="error"
            variant="outlined"
            startIcon={<DeleteOutlineRounded />}
            onClick={onConfirm}
          >
            {t("removeCalendar.confirm")}
          </AppButton>
        </SheetAnswers>
      </Stack>
    </ResponsiveSheet>
  )
}
