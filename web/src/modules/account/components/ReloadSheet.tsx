import RefreshRounded from "@mui/icons-material/RefreshRounded"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { ReloadQuestion } from "./ReloadQuestion"

export type ReloadSheetProps = { open: boolean; onClose: () => void }

/** Asks before a reload that would lose edits. */
export function ReloadSheet({ open, onClose }: ReloadSheetProps) {
  const { t } = useTranslation("account")
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t("state.reload")}
      symbol={{ icon: <RefreshRounded /> }}
      width={420}
    >
      <ReloadQuestion onClose={onClose} />
    </ResponsiveSheet>
  )
}
