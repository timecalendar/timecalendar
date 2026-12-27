import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"

/** A short question, then its links, on one line when there is room. */
export const QuietLine = ({
  apart,
  children,
}: {
  /** Two links side by side, not a question and its link. */
  apart?: boolean
  children: ReactNode
}) => (
  <Stack
    direction="row"
    useFlexGap
    sx={{
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "center",
      columnGap: apart ? 6 : 2,
    }}
  >
    {children}
  </Stack>
)
