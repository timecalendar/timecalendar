import Button from "@mui/material/Button"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { ResponsiveSheet } from "@/design/components"

type Props = {
  title?: ReactNode
  text?: ReactNode
  open?: boolean
  onClose: () => void
}

const ErrorDialog = ({ title, text, open = false, onClose }: Props) => (
  <ResponsiveSheet
    open={open}
    onClose={onClose}
    title={title ?? "Erreur"}
    actions={
      <Button variant="contained" onClick={onClose} autoFocus>
        Fermer
      </Button>
    }
  >
    <Typography component="div" sx={{ color: "text.secondary" }}>
      {text ?? "Une erreur est survenue."}
    </Typography>
  </ResponsiveSheet>
)

export default ErrorDialog
