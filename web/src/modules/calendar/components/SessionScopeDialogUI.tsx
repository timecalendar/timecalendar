import Dialog from "@mui/material/Dialog"
import DialogActions from "@mui/material/DialogActions"
import DialogContent from "@mui/material/DialogContent"
import DialogTitle from "@mui/material/DialogTitle"
import FormControlLabel from "@mui/material/FormControlLabel"
import Radio from "@mui/material/Radio"
import RadioGroup from "@mui/material/RadioGroup"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import type { SessionScope } from "../store/workspaceEdits"

export type SessionScopeDialogUIProps = {
  open: boolean
  /** The action being applied, e.g. "Marquer comme examen". */
  title: string
  onCancel: () => void
  onConfirm: (scope: SessionScope) => void
}

/**
 * Asks whether an action applies to one session or to every session of the
 * subject, in the style of a recurring-event prompt. Enter confirms, Escape
 * cancels.
 */
export function SessionScopeDialogUI({
  open,
  title,
  onCancel,
  onConfirm,
}: SessionScopeDialogUIProps) {
  const { t } = useTranslation("calendar")
  const titleId = useId()
  const [scope, setScope] = useState<SessionScope>("occurrence")
  // "Cette séance" is selected again on every opening.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setScope("occurrence")
  }

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      aria-labelledby={titleId}
      maxWidth="xs"
      fullWidth
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onConfirm(scope)
        }}
      >
        <DialogTitle id={titleId}>{title}</DialogTitle>
        <DialogContent>
          <RadioGroup
            aria-labelledby={titleId}
            name="session-scope"
            value={scope}
            onChange={(_, value) => setScope(value as SessionScope)}
            onKeyDown={(event) => {
              // Radios do not submit on Enter in every browser.
              if (event.key !== "Enter") return
              event.preventDefault()
              onConfirm(scope)
            }}
          >
            <FormControlLabel
              value="occurrence"
              control={<Radio autoFocus />}
              label={t("sessionScope.occurrence")}
            />
            <FormControlLabel
              value="subject"
              control={<Radio />}
              label={t("sessionScope.subject")}
            />
          </RadioGroup>
        </DialogContent>
        <DialogActions>
          <AppButton variant="text" onClick={onCancel}>
            {t("sessionScope.cancel")}
          </AppButton>
          <AppButton
            type="submit"
            sx={(theme) => ({
              minWidth: 72,
              borderRadius: `${theme.design.radius.full}px`,
            })}
          >
            {t("sessionScope.confirm")}
          </AppButton>
        </DialogActions>
      </form>
    </Dialog>
  )
}
