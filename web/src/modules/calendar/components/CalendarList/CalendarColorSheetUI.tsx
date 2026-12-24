import Box from "@mui/material/Box"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@timecalendar/design/components"
import type { SavedCalendar } from "../../types"
import { ColorSwatchesUI } from "../AddCalendarDialog/ColorSwatchesUI"

export type CalendarColorSheetUIProps = {
  /** The calendar to recolour; null while the sheet is closed. */
  calendar: SavedCalendar | null
  onClose: () => void
  onChange: (id: string, color: string) => void
}

/** Changes a calendar's colour at once, with the calendar still in view. */
export function CalendarColorSheetUI({
  calendar,
  onClose,
  onChange,
}: CalendarColorSheetUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <ResponsiveSheet
      open={calendar !== null}
      onClose={onClose}
      width={420}
      title={
        calendar && t("calendarList.colorSheet.title", { name: calendar.name })
      }
      actions={
        <AppButton onClick={onClose}>
          {t("calendarList.colorSheet.done")}
        </AppButton>
      }
    >
      {calendar && (
        <Box sx={{ py: 2 }}>
          <ColorSwatchesUI
            hideLabel
            value={calendar.color}
            onChange={(color) => onChange(calendar.id, color)}
          />
        </Box>
      )}
    </ResponsiveSheet>
  )
}
