import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useDeleteAccount } from "../business/useDeleteAccount"
import { DeleteAccountQuestion } from "./DeleteAccountQuestion"

export type DeleteAccountSheetProps = { open: boolean; onClose: () => void }

/**
 * Deleting the account, from the question to its end. Once it has started, the
 * dialog stays: closing it would look like giving up, and nothing can.
 */
export function DeleteAccountSheet({ open, onClose }: DeleteAccountSheetProps) {
  const { t } = useTranslation("account")
  const deletion = useDeleteAccount()
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      dismissDisabled={deletion.isRunning}
      title={t("delete.title")}
      symbol={{ icon: <DeleteOutlineRounded />, tone: "danger" }}
      width={420}
    >
      <DeleteAccountQuestion deletion={deletion} onClose={onClose} />
    </ResponsiveSheet>
  )
}
