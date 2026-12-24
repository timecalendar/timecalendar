import { useTranslation } from "react-i18next"
import { useWorkspaceStore } from "../store/calendarStore"

/**
 * What to say once an edit is done: `message`, or that the edit only lasts for
 * this visit when the browser cannot save.
 */
export function useSavedMessage() {
  const { t } = useTranslation("calendar")
  return (message: string) =>
    useWorkspaceStore.getState().storage === "saved"
      ? message
      : t("storage.keptUntilClose")
}
