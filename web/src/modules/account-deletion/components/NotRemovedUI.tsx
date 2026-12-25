import Alert from "@mui/material/Alert"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import type { DeletionLanguage } from "../constants"

export type NotRemovedUIProps = {
  lang: DeletionLanguage
  isRunning: boolean
  onRetry: () => void
}

/** The account is deleted, and some of it may still be in this browser. */
export function NotRemovedUI({ lang, isRunning, onRetry }: NotRemovedUIProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  return (
    <Alert
      severity="warning"
      action={
        <AppButton variant="text" loading={isRunning} onClick={onRetry}>
          {t("action.retry")}
        </AppButton>
      }
    >
      {t("result.notRemoved")}
    </Alert>
  )
}
