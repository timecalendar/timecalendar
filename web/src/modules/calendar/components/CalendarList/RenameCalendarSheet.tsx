import { useId } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@/design/components"
import type { SavedCalendar } from "../../types"
import { RenameCalendarForm } from "./RenameCalendarForm"

export type RenameCalendarSheetProps = {
  /** The calendar to rename; null while the sheet is closed. */
  calendar: SavedCalendar | null
  onClose: () => void
  onRename: (id: string, name: string) => void
}

/** Renames a saved calendar. */
export function RenameCalendarSheet({
  calendar,
  onClose,
  onRename,
}: RenameCalendarSheetProps) {
  const { t } = useTranslation("calendar")
  const formId = useId()
  return (
    <ResponsiveSheet
      open={calendar !== null}
      onClose={onClose}
      title={t("calendarList.renameSheet.title")}
      width={420}
      actions={
        <>
          <AppButton variant="text" onClick={onClose}>
            {t("calendarList.renameSheet.cancel")}
          </AppButton>
          <AppButton type="submit" form={formId}>
            {t("calendarList.renameSheet.save")}
          </AppButton>
        </>
      }
    >
      {calendar && (
        <RenameCalendarForm
          key={calendar.id}
          formId={formId}
          defaultName={calendar.name}
          onSubmit={({ name }) => onRename(calendar.id, name)}
        />
      )}
    </ResponsiveSheet>
  )
}
