import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

export type ActionCardUIProps = {
  icon: ReactNode
  title: string
  description: string
  onClick: () => void
  /** The recommended way in: accent border and icon. */
  primary?: boolean
}

/** A large choice card of the welcome screen. */
export function ActionCardUI({
  icon,
  title,
  description,
  onClick,
  primary = false,
}: ActionCardUIProps) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "flex-start",
          gap: 3,
          width: "100%",
          textAlign: "start",
          p: 4,
          borderRadius: `${theme.design.radius.lg}px`,
          border: "1px solid",
          borderColor: primary
            ? palette.accent.default
            : palette.border.default,
          backgroundColor: primary ? palette.accent.subtle : palette.bg.surface,
          transition: "border-color 120ms, box-shadow 120ms",
          "&:hover": {
            borderColor: primary ? palette.accent.hover : palette.border.strong,
            boxShadow: palette.elevation.sm,
          },
          "&.Mui-focusVisible": {
            outline: `2px solid ${palette.border.focus}`,
            outlineOffset: 2,
          },
        }
      }}
    >
      <Box
        aria-hidden
        sx={(theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "flex",
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            width: 36,
            height: 36,
            borderRadius: `${theme.design.radius.md}px`,
            backgroundColor: primary
              ? palette.accent.default
              : palette.bg.sunken,
            color: primary ? palette.fg.onAccent : palette.fg.muted,
            "& > svg": { fontSize: 20 },
          }
        }}
      >
        {icon}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, lineHeight: 1.35 }}>
          {title}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
          {description}
        </Typography>
      </Box>
    </ButtonBase>
  )
}
