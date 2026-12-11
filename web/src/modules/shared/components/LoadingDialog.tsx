import CircularProgress from "@mui/material/CircularProgress"
import Dialog from "@mui/material/Dialog"
import DialogContent from "@mui/material/DialogContent"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { useTranslation } from "react-i18next"

type Props = {
  text?: string
  open?: boolean
}

/** A blocking progress dialog: no close button, no backdrop dismissal. */
const LoadingDialog = ({ text, open = false }: Props) => {
  const { t } = useTranslation()
  const labelId = useId()
  return (
    <Dialog open={open} aria-labelledby={labelId} maxWidth="xs" fullWidth>
      <DialogContent sx={{ py: 6 }}>
        <Stack direction="row" spacing={4} sx={{ alignItems: "center" }}>
          <CircularProgress size={28} aria-hidden />
          <Typography id={labelId} sx={{ color: "text.secondary" }}>
            {text ?? t("loading.dialog")}
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}

export default LoadingDialog
