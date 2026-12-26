import Box from "@mui/material/Box"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ChoiceRows,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import type { SessionScope } from "../store/workspaceEdits"

export type SessionScopeDialogUIProps = {
  open: boolean
  /** The action being applied, e.g. "Marquer comme examen". */
  title: string
  /** What the button does, in one verb. */
  confirmLabel: string
  onCancel: () => void
  onConfirm: (scope: SessionScope) => void
}

/**
 * Asks whether an action applies to one session or to every session of the
 * subject. Enter confirms, Escape cancels.
 */
export function SessionScopeDialogUI({
  open,
  title,
  confirmLabel,
  onCancel,
  onConfirm,
}: SessionScopeDialogUIProps) {
  const { t } = useTranslation("calendar")
  const id = useId()
  const [scope, setScope] = useState<SessionScope>("occurrence")
  // "Cette séance" is selected again on every opening.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setScope("occurrence")
  }

  return (
    <ResponsiveSheet
      open={open}
      onClose={onCancel}
      width={420}
      title={<span id={`${id}-title`}>{title}</span>}
      actions={
        <SheetAnswers
          cancel={
            <AppButton variant="text" onClick={onCancel}>
              {t("sessionScope.cancel")}
            </AppButton>
          }
        >
          <AppButton type="submit" form={id}>
            {confirmLabel}
          </AppButton>
        </SheetAnswers>
      }
    >
      <Box
        component="form"
        id={id}
        onSubmit={(event) => {
          event.preventDefault()
          onConfirm(scope)
        }}
        sx={{ pt: 3, pb: 2 }}
      >
        <ChoiceRows
          labelledBy={`${id}-title`}
          value={scope}
          onChange={setScope}
          choices={[
            { value: "occurrence", label: t("sessionScope.occurrence") },
            { value: "subject", label: t("sessionScope.subject") },
          ]}
          autoFocus
          onEnter={() => onConfirm(scope)}
        />
      </Box>
    </ResponsiveSheet>
  )
}
