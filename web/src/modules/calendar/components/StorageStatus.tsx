import { useTranslation } from "react-i18next"
import { useWorkspaceStore } from "../store/calendarStore"

/** Where the student's edits are kept, in one line. */
export function StorageStatus() {
  const { t } = useTranslation("calendar")
  const storage = useWorkspaceStore((state) => state.storage)
  return t(storage === "saved" ? "storage.browserOnly" : `storage.${storage}`)
}
