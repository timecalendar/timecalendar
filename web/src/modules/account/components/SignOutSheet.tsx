import LogoutRounded from "@mui/icons-material/LogoutRounded"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { SignOutQuestion } from "./SignOutQuestion"

export type SignOutSheetProps = {
  open: boolean
  onClose: () => void
  onViewRefused: () => void
}

/** Signing out of this browser, which always removes the data. */
export function SignOutSheet({
  open,
  onClose,
  onViewRefused,
}: SignOutSheetProps) {
  const { t } = useTranslation("account")
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t("signOut.title")}
      symbol={{ icon: <LogoutRounded /> }}
      width={420}
    >
      <SignOutQuestion onClose={onClose} onViewRefused={onViewRefused} />
    </ResponsiveSheet>
  )
}
