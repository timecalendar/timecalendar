import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import Stack from "@mui/material/Stack"
import { AppButton } from "@/design/components"

/** Reset (customized subjects only), cancel and save. */
export function SubjectEditorActionsUI({
  canSave,
  onReset,
  onCancel,
}: {
  canSave: boolean
  onReset?: () => void
  onCancel: () => void
}) {
  return (
    <Stack
      direction="row"
      spacing={2}
      sx={{ pt: 1, justifyContent: "space-between", alignItems: "center" }}
    >
      {onReset ? (
        <AppButton
          variant="text"
          color="error"
          startIcon={<RestartAltRounded />}
          onClick={onReset}
        >
          Réinitialiser
        </AppButton>
      ) : (
        <span />
      )}
      <Stack direction="row" spacing={2}>
        <AppButton variant="text" onClick={onCancel}>
          Annuler
        </AppButton>
        <AppButton type="submit" variant="contained" disabled={!canSave}>
          Enregistrer
        </AppButton>
      </Stack>
    </Stack>
  )
}
