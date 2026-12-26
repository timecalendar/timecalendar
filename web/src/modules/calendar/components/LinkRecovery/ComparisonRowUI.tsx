import CheckRounded from "@mui/icons-material/CheckRounded"
import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

/** One side of the comparison: a cross for what was pasted, a tick for the right link. */
export function ComparisonRowUI({
  tone,
  label,
  children,
}: {
  tone: "danger" | "success"
  label: string
  children: ReactNode
}) {
  const Icon = tone === "danger" ? CloseRounded : CheckRounded
  return (
    <Stack direction="row" spacing={3} sx={{ alignItems: "flex-start" }}>
      <Box
        aria-hidden
        sx={(theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
            width: 24,
            height: 24,
            mt: 0.5,
            borderRadius: 999,
            bgcolor: palette.feedback[tone].bg,
            color: palette.feedback[tone].fg,
            "& > svg": { fontSize: 16 },
          }
        }}
      >
        <Icon />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {label}
        </Typography>
        {children}
      </Box>
    </Stack>
  )
}
