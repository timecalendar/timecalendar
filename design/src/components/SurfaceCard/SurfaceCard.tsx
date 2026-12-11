import Paper, { type PaperProps } from "@mui/material/Paper"
import type { SxProps, Theme } from "@mui/material/styles"
import type { ElementType, ReactNode } from "react"

type SxItem = Exclude<SxProps<Theme>, ReadonlyArray<unknown>>
const toSxArray = (sx?: SxProps<Theme>): ReadonlyArray<SxItem> =>
  sx ? (Array.isArray(sx) ? (sx as ReadonlyArray<SxItem>) : [sx as SxItem]) : []

const PADDING = { none: 0, md: 5, lg: { xs: 6, md: 10 } } as const

export type SurfaceCardProps = {
  children: ReactNode
  /** `sunken` for a quiet inset panel, `accent` for a highlighted call-out. */
  tone?: "surface" | "sunken" | "accent"
  padding?: keyof typeof PADDING
  /** Lifts the border on hover, for a card that is wholly a link. */
  interactive?: boolean
  component?: ElementType
  sx?: PaperProps["sx"]
}

/** A flat, outlined surface: the one card shape of the site. */
export const SurfaceCard = ({
  children,
  tone = "surface",
  padding = "md",
  interactive = false,
  component = "div",
  sx,
}: SurfaceCardProps) => (
  <Paper
    variant="outlined"
    component={component}
    sx={[
      (theme) => {
        const { palette } = theme.vars ?? theme
        return {
          p: PADDING[padding],
          borderRadius: `${theme.design.radius.xl}px`,
          height: interactive ? "100%" : undefined,
          backgroundColor:
            tone === "sunken"
              ? palette.bg.sunken
              : tone === "accent"
                ? palette.accent.subtle
                : palette.bg.surface,
          borderColor:
            tone === "accent" ? "transparent" : palette.border.default,
          ...(interactive && {
            transition: `border-color ${theme.design.motion.duration.fast}ms ${theme.design.motion.easing.standard}, box-shadow ${theme.design.motion.duration.base}ms ${theme.design.motion.easing.standard}`,
            "&:hover": {
              borderColor: palette.border.strong,
              boxShadow: palette.elevation.sm,
            },
          }),
        }
      },
      ...toSxArray(sx),
    ]}
  >
    {children}
  </Paper>
)
