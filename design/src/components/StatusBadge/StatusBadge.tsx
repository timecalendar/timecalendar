import Box from "@mui/material/Box"
import type { Theme } from "@mui/material/styles"
import type { ReactNode } from "react"
import type { FeedbackTone } from "../../tokens/types"
import { pillSx } from "./pillSx"

export { EventColorChip, type EventColorChipProps } from "./EventColorChip"

export type BadgeTone = "neutral" | "accent" | FeedbackTone

export type StatusBadgeProps = {
  label: ReactNode
  tone?: BadgeTone
  icon?: ReactNode
  size?: "small" | "medium"
}

const toneColors = (theme: Theme, tone: BadgeTone) => {
  const { palette } = theme.vars ?? theme
  if (tone === "neutral")
    return {
      bg: palette.bg.sunken,
      fg: palette.fg.muted,
      border: palette.border.default,
    }
  if (tone === "accent")
    return {
      bg: palette.accent.subtle,
      fg: palette.accent.fg,
      border: "transparent",
    }
  return palette.feedback[tone]
}

/** A semantic status pill: neutral, accent or one of the feedback tones. */
export const StatusBadge = ({
  label,
  tone = "neutral",
  icon,
  size = "small",
}: StatusBadgeProps) => (
  <Box
    component="span"
    sx={(theme) => {
      const colors = toneColors(theme, tone)
      return {
        ...pillSx(size),
        backgroundColor: colors.bg,
        color: colors.fg,
        borderColor: colors.border,
      }
    }}
  >
    {icon}
    <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis" }}>
      {label}
    </Box>
  </Box>
)
