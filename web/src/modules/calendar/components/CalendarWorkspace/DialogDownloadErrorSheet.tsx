import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import Button from "@mui/material/Button"
import { useTranslation } from "react-i18next"
import { EmptyState, ResponsiveSheet } from "@timecalendar/design/components"

export type DialogDownloadErrorSheetProps = {
  onClose: () => void
  onRetry: () => void
}

/** Localized dismissible fallback when a lazy dialog chunk fails to download. */
export function DialogDownloadErrorSheet({
  onClose,
  onRetry,
}: DialogDownloadErrorSheetProps) {
  const { t } = useTranslation()
  return (
    <ResponsiveSheet
      open
      onClose={onClose}
      title={t("error.title")}
      width={420}
    >
      <EmptyState
        size="compact"
        icon={<ErrorOutlineRounded />}
        title={t("error.title")}
        description={t("error.contentDescription")}
        action={
          <Button variant="contained" onClick={onRetry}>
            {t("actions.retry")}
          </Button>
        }
      />
    </ResponsiveSheet>
  )
}
