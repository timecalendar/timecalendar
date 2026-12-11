import Button from "@mui/material/Button"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"

type Props = {
  title?: ReactNode
  text?: ReactNode
  open?: boolean
  onClose: () => void
}

const ErrorDialog = ({ title, text, open = false, onClose }: Props) => {
  const { t } = useTranslation()
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={title ?? t("error.dialogTitle")}
      actions={
        <Button variant="contained" onClick={onClose} autoFocus>
          {t("actions.close")}
        </Button>
      }
    >
      <Typography component="div" sx={{ color: "text.secondary" }}>
        {text ?? t("error.dialogText")}
      </Typography>
    </ResponsiveSheet>
  )
}

export default ErrorDialog
