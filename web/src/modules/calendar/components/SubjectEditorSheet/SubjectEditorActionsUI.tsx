import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"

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
  const { t } = useTranslation("calendar")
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
          {t("subjects.editor.resetButton")}
        </AppButton>
      ) : (
        <span />
      )}
      <Stack direction="row" spacing={2}>
        <AppButton variant="text" onClick={onCancel}>
          {t("subjects.editor.cancel")}
        </AppButton>
        <AppButton type="submit" variant="contained" disabled={!canSave}>
          {t("subjects.editor.save")}
        </AppButton>
      </Stack>
    </Stack>
  )
}
