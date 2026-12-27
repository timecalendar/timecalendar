import Box from "@mui/material/Box"
import type { ReactNode } from "react"
import type { FeedbackTone } from "../../tokens/types"

export type SymbolTone = "accent" | FeedbackTone

export type SymbolTileProps = {
  /** A Material icon: it says how things are before any word does. */
  icon: ReactNode
  tone?: SymbolTone
  size?: "default" | "compact"
}

/** The symbol over a title, on a ground of its tone. */
export const SymbolTile = ({
  icon,
  tone = "accent",
  size = "default",
}: SymbolTileProps) => (
  <Box
    aria-hidden
    sx={(theme) => {
      const { palette } = theme.vars ?? theme
      const compact = size === "compact"
      const tile = compact ? 40 : 56
      const colors =
        tone === "accent"
          ? { bg: palette.accent.subtle, fg: palette.accent.fg }
          : palette.feedback[tone]
      return {
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: tile,
        height: tile,
        borderRadius: `${theme.design.radius.lg}px`,
        backgroundColor: colors.bg,
        color: colors.fg,
        "& > svg": { fontSize: compact ? 20 : 28 },
      }
    }}
  >
    {icon}
  </Box>
)
