import { useId } from "react"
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
  const formId = useId()
  return (
    <ResponsiveSheet
      open={calendar !== null}
      onClose={onClose}
      title="Renommer le calendrier"
      width={420}
      actions={
        <>
          <AppButton variant="text" onClick={onClose}>
            Annuler
          </AppButton>
          <AppButton type="submit" form={formId}>
            Enregistrer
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
