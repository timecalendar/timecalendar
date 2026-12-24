import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

type PageTextProps = { muted?: boolean; children: ReactNode }

export const PageText = ({ muted, children }: PageTextProps) => (
  <Typography
    variant={muted ? "body2" : "body1"}
    color={muted ? "fg.muted" : undefined}
    sx={{ overflowWrap: "anywhere" }}
  >
    {children}
  </Typography>
)
