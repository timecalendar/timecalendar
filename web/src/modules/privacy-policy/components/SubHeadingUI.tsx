import Typography from "@mui/material/Typography"
import type { PropsWithChildren } from "react"

/** A heading inside a section. */
export function SubHeadingUI({ children }: PropsWithChildren) {
  return (
    <Typography variant="title" component="h3" sx={{ pt: 1 }}>
      {children}
    </Typography>
  )
}
