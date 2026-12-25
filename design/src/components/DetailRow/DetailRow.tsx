import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"

export type DetailRowProps = {
  icon: ReactNode
  /** What the icon stands next to: the first line of a text, or a small field. */
  alignTo?: "text" | "field"
  children: ReactNode
}

/** In the middle of a small field, which grows with the text. */
const BESIDE_FIELD = "calc((1.4375rem + 17px - 20px) / 2)"

/**
 * One line of the details of a class or an event, or one group of its form: a
 * muted icon and its content.
 */
export const DetailRow = ({
  icon,
  alignTo = "text",
  children,
}: DetailRowProps) => (
  <Stack direction="row" spacing={3} sx={{ alignItems: "flex-start" }}>
    <Box
      aria-hidden
      sx={{
        display: "flex",
        color: "text.secondary",
        pt: alignTo === "field" ? BESIDE_FIELD : "2px",
        "& > svg": { fontSize: 20 },
      }}
    >
      {icon}
    </Box>
    <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
  </Stack>
)
