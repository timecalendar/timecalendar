import type { TFunction } from "i18next"
import { MAX_CALENDARS } from "../../store/workspaceDefaults"
import {
  CalendarChangedError,
  CalendarLimitError,
} from "../../store/workspaceEdits"
import type { SavedCalendar, SyncedCalendar } from "../../types"

/** Called once a calendar is saved in the workspace. */
export type CalendarAddedHandler = (
  calendar: SavedCalendar,
  synced: SyncedCalendar | null,
  undo?: (() => Promise<void>) | null,
) => void

/** The labels of the export tools schools use, by assistant slug. */
export const ASSISTANT_LABELS: Record<string, string> = {
  ade: "ADE",
  celcat: "Celcat",
  hplanning: "Hyperplanning",
}

/** A user-facing message for a failed import. */
export const importErrorMessage = (
  error: unknown,
  t: TFunction<"calendar">,
) => {
  if (error instanceof CalendarLimitError)
    return t("addCalendar.limitReached", { max: MAX_CALENDARS })
  if (error instanceof CalendarChangedError)
    return error.isAvailable
      ? t("missingCalendar.availableAgain")
      : t("missingCalendar.notReplaced")
  // A TypeError is the browser saying in English that the network is gone.
  return error instanceof Error &&
    !(error instanceof TypeError) &&
    error.message
    ? error.message
    : t("addCalendar.importError")
}
