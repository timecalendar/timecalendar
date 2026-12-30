import { downloadKey, useNeededDownload } from "../../data/queries/download"
import type { AddCalendarDialogProps } from "../AddCalendarDialog/AddCalendarDialog"

export const ADD_CALENDAR_DIALOG = {
  name: "add-calendar-dialog",
  load: () => import("../AddCalendarDialog/AddCalendarDialog"),
  failWhenOffline: true,
}

export const ADD_CALENDAR_DIALOG_KEY = downloadKey(ADD_CALENDAR_DIALOG)

/** Downloads `AddCalendarDialog` on demand with TanStack Query retryable recovery. */
export function DownloadedAddCalendarDialog(props: AddCalendarDialogProps) {
  const { AddCalendarDialog } = useNeededDownload(ADD_CALENDAR_DIALOG)
  return <AddCalendarDialog {...props} />
}
