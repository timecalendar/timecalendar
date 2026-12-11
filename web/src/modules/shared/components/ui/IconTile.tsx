import Box from "@mui/material/Box"
import type { ReactNode } from "react"

export type IconTileProps = {
  children: ReactNode
  size?: number
  tone?: "accent" | "solid" | "neutral"
}

/** A rounded icon tile for cards and lists. */
export function IconTile({
  children,
  size = 48,
  tone = "accent",
}: IconTileProps) {
  return (
    <Box
      aria-hidden
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: size,
          height: size,
          borderRadius: `${theme.design.radius.lg}px`,
          backgroundColor:
            tone === "solid"
              ? palette.accent.default
              : tone === "neutral"
                ? palette.bg.sunken
                : palette.accent.subtle,
          color:
            tone === "solid"
              ? palette.fg.onAccent
              : tone === "neutral"
                ? palette.fg.muted
                : palette.accent.fg,
          "& > svg": { fontSize: size / 2 },
        }
      }}
    >
      {children}
    </Box>
  )
}
