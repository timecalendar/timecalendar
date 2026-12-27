import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

/** A quiet line in the middle of the page. */
export const PageText = ({ children }: { children: ReactNode }) => (
  <Typography
    component="div"
    color="fg.muted"
    sx={{ textAlign: "center", textWrap: "balance", overflowWrap: "anywhere" }}
  >
    {children}
  </Typography>
)
