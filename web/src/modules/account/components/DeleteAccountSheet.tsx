import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { DeleteAccountQuestion } from "./DeleteAccountQuestion"

export type DeleteAccountSheetProps = { open: boolean; onClose: () => void }

/** Deleting the account, from the question to its end. */
export function DeleteAccountSheet({ open, onClose }: DeleteAccountSheetProps) {
  const { t } = useTranslation("account")
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t("delete.title")}
      width={420}
    >
      <DeleteAccountQuestion onClose={onClose} />
    </ResponsiveSheet>
  )
}
