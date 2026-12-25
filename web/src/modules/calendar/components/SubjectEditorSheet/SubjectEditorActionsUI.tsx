import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"

/** Reset (customized subjects only), cancel and save. */
export function SubjectEditorActionsUI({
  formId,
  canSave,
  onReset,
  onCancel,
}: {
  /** The form that the save button submits, from the bar of the sheet. */
  formId: string
  canSave: boolean
  onReset?: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation("calendar")
  return (
    <Stack
      direction="row"
      // A large text puts them on several lines, uncut.
      sx={{ width: "100%", gap: 2, flexWrap: "wrap" }}
    >
      {onReset && (
        <AppButton
          variant="text"
          color="error"
          startIcon={<RestartAltRounded />}
          onClick={onReset}
        >
          {t("subjects.editor.resetButton")}
        </AppButton>
      )}
      <Stack
        direction="row"
        sx={{
          ml: "auto",
          gap: 2,
          flexWrap: "wrap-reverse",
          justifyContent: "flex-end",
        }}
      >
        <AppButton variant="text" onClick={onCancel}>
          {t("subjects.editor.cancel")}
        </AppButton>
        <AppButton type="submit" form={formId} disabled={!canSave}>
          {t("subjects.editor.save")}
        </AppButton>
      </Stack>
    </Stack>
  )
}
