import type { TFunction } from "i18next"
import type { SavedCalendar, SyncedCalendar } from "../../types"

/** Called once a calendar is saved in the workspace. */
export type CalendarAddedHandler = (
  calendar: SavedCalendar,
  synced: SyncedCalendar | null,
) => void

/** The labels of the export tools schools use, by assistant slug. */
export const ASSISTANT_LABELS: Record<string, string> = {
  ade: "ADE",
  celcat: "Celcat",
  hplanning: "Hyperplanning",
}

/** A user-facing message for a failed import. */
export const importErrorMessage = (error: unknown, t: TFunction<"calendar">) =>
  error instanceof Error && error.message
    ? error.message
    : t("addCalendar.importError")
