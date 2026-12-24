import { useTranslation } from "react-i18next"
import { useAccountScreens } from "@/modules/account/data/accountContext"
import { useWorkspaceStore } from "../store/calendarStore"

/** Where the student's edits are kept, in one line. */
export function StorageStatus() {
  const { t } = useTranslation("calendar")
  const account = useAccountScreens()
  const storage = useWorkspaceStore((state) => state.storage)
  const line = t(
    storage === "saved" ? "storage.browserOnly" : `storage.${storage}`,
  )
  // A full storage is not a state of the account: its line stays.
  if (!account || storage === "full") return line
  return <account.AccountStorageLine>{line}</account.AccountStorageLine>
}
