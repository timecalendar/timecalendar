import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"

/** A short question, then its links, on one line when there is room. */
export const QuietLine = ({ children }: { children: ReactNode }) => (
  <Stack
    direction="row"
    useFlexGap
    sx={{
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "center",
      columnGap: 4,
    }}
  >
    {children}
  </Stack>
)
