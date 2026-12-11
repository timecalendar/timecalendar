import Box from "@mui/material/Box"
import type { ReactNode } from "react"
import { resolveEventAppearances } from "../../color/eventAppearance"
import { pillSx } from "./pillSx"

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
