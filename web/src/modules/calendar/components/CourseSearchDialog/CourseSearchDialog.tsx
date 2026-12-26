import Dialog from "@mui/material/Dialog"
import { useTheme } from "@mui/material/styles"
import useMediaQuery from "@mui/material/useMediaQuery"
import { useTranslation } from "react-i18next"
import type { WorkspaceEvent } from "../../types"
import { SearchPanel } from "./SearchPanel"

export type CourseSearchDialogProps = {
  open: boolean
  onClose: () => void
  events: readonly WorkspaceEvent[]
  /** What the filter of the exams looks in, when it is not `events`. */
  readExams?: () => readonly WorkspaceEvent[]
  now: Date
  /** Enter or click on a result. */
  onPick: (event: WorkspaceEvent) => void
  /** Shows each result's calendar (several calendars are visible). */
  showCalendar?: boolean
  /** Names the dialog and its field when the class is not searched to be shown. */
  label?: string
}

/** The ⌘K command palette over the visible courses. */
export function CourseSearchDialog({
  open,
  onClose,
  label,
  ...panel
}: CourseSearchDialogProps) {
  const { t } = useTranslation("calendar")
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true })
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={phone}
      fullWidth
      sx={{ "& .MuiDialog-container": { alignItems: "flex-start" } }}
      slotProps={{
        paper: {
          "aria-label": label ?? t("search.label"),
          sx: phone
            ? {}
            : {
                maxWidth: 600,
                mt: "12vh",
                maxHeight: "70vh",
                overflow: "hidden",
              },
        },
      }}
    >
      {/* Mounted only while open: every opening starts from an empty query. */}
      <SearchPanel
        {...panel}
        label={label ?? t("search.label")}
        onClose={onClose}
        phone={phone}
      />
    </Dialog>
  )
}
