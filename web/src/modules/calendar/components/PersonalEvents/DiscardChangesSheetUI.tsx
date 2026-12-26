import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"

export type DiscardChangesSheetUIProps = {
  open: boolean
  onKeep: () => void
  onDiscard: () => void
}

/** Asks before closing a form that has something typed in it. */
export function DiscardChangesSheetUI({
  open,
  onKeep,
  onDiscard,
}: DiscardChangesSheetUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <ResponsiveSheet
      open={open}
      onClose={onKeep}
      title={t("personalEvents.discard.title")}
      width={420}
      actions={
        <SheetAnswers
          cancel={
            <AppButton variant="text" onClick={onKeep}>
              {t("personalEvents.discard.keep")}
            </AppButton>
          }
        >
          <AppButton color="error" onClick={onDiscard}>
            {t("personalEvents.discard.confirm")}
          </AppButton>
        </SheetAnswers>
      }
    >
      <Typography sx={{ color: "text.secondary" }}>
        {t("personalEvents.discard.body")}
      </Typography>
    </ResponsiveSheet>
  )
}
