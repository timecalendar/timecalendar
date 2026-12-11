import Typography from "@mui/material/Typography"
import { AppButton, ResponsiveSheet } from "@/design/components"

export type RemoveCalendarSheetUIProps = {
  open: boolean
  /** The calendar's name (kept while the sheet animates out). */
  name: string
  onCancel: () => void
  onConfirm: () => void
}

/** Confirms removing a calendar from this browser. */
export function RemoveCalendarSheetUI({
  open,
  name,
  onCancel,
  onConfirm,
}: RemoveCalendarSheetUIProps) {
  return (
    <ResponsiveSheet
      open={open}
      onClose={onCancel}
      title="Supprimer ce calendrier ?"
      width={420}
      actions={
        <>
          <AppButton variant="text" onClick={onCancel}>
            Annuler
          </AppButton>
          <AppButton color="error" onClick={onConfirm}>
            Supprimer
          </AppButton>
        </>
      }
    >
      <Typography sx={{ color: "text.secondary" }}>
        « {name} » disparaîtra de ce navigateur. Vous pourrez l’ajouter à
        nouveau plus tard avec son lien.
      </Typography>
    </ResponsiveSheet>
  )
}
