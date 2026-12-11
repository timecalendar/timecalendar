import Box from "@mui/material/Box"
import type { Theme } from "@mui/material/styles"
import type { ReactNode } from "react"
import { resolveEventAppearances } from "../../color/eventAppearance"
import type { FeedbackTone } from "../../tokens/types"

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

const pillSx = (size: "small" | "medium") => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 1.5,
  maxWidth: "100%",
  minHeight: size === "small" ? 24 : 30,
  paddingInline: size === "small" ? 2.5 : 3.5,
  borderRadius: 999,
  border: "1px solid",
  fontSize: size === "small" ? "0.75rem" : "0.8125rem",
  fontWeight: 650,
  lineHeight: 1.2,
  whiteSpace: "nowrap" as const,
  "& > svg": { fontSize: size === "small" ? 14 : 16 },
})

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

export type EventColorChipProps = {
  label: ReactNode
  /** The course colour, any opaque hex; invalid values fall back to slate. */
  color: string
  size?: "small" | "medium"
}

/**
 * A calendar course pill: the event colour mapped through the OKLCH event
 * appearance, so its text clears WCAG AA in both schemes.
 */
export const EventColorChip = ({
  label,
  color,
  size = "small",
}: EventColorChipProps) => {
  const { light, dark } = resolveEventAppearances(color)
  return (
    <Box
      component="span"
      sx={[
        {
          ...pillSx(size),
          backgroundColor: light.surface,
          color: light.foreground,
          borderColor: light.border,
        },
        (theme) =>
          theme.applyStyles("dark", {
            backgroundColor: dark.surface,
            color: dark.foreground,
            borderColor: dark.border,
          }),
      ]}
    >
      <Box
        component="span"
        aria-hidden
        sx={[
          {
            width: 8,
            height: 8,
            borderRadius: "50%",
            flexShrink: 0,
            backgroundColor: light.accent,
          },
          (theme) =>
            theme.applyStyles("dark", { backgroundColor: dark.accent }),
        ]}
      />
      <Box
        component="span"
        sx={{ overflow: "hidden", textOverflow: "ellipsis" }}
      >
        {label}
      </Box>
    </Box>
  )
}
