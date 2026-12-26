import Box from "@mui/material/Box"
import { resolveEventAppearances } from "../../color/eventAppearance"

export type EventColorBarProps = {
  /** The color of the event, any opaque hex. */
  color: string
  /** As high as what stands next to it unless given. */
  height?: string
}

/**
 * The color of an event before its title, in the middle of the column that the
 * icons of the lines under it make.
 */
export const EventColorBar = ({ color, height }: EventColorBarProps) => {
  const { light, dark } = resolveEventAppearances(color)
  return (
    <Box
      aria-hidden
      sx={[
        {
          width: 5,
          height,
          flexShrink: 0,
          marginInline: "7.5px",
          borderRadius: 999,
          backgroundColor: light.accent,
          // The high contrast mode of the system would take the color away.
          forcedColorAdjust: "none",
        },
        (theme) => theme.applyStyles("dark", { backgroundColor: dark.accent }),
      ]}
    />
  )
}
