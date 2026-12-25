import ButtonBase from "@mui/material/ButtonBase"
import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

/** One thing that still helps, with what it gives. */
export function ChoiceUI({
  icon,
  action,
  title,
  body,
  onClick,
}: {
  icon: ReactNode
  /** What a press does: opens, copies. */
  action: ReactNode
  title: string
  body: string
  onClick: () => void
}) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          display: "flex",
          gap: 4,
          p: 4,
          textAlign: "left",
          border: 1,
          borderColor: palette.border.default,
          borderRadius: `${theme.design.radius.xl}px`,
          "&:hover": { borderColor: palette.border.strong },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: palette.primary.main,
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
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
            width: 40,
            height: 40,
            borderRadius: `${theme.design.radius.lg}px`,
            bgcolor: palette.accent.subtle,
            color: palette.accent.fg,
          }
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 650 }}>{title}</Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {body}
        </Typography>
      </Box>
      <Box
        aria-hidden
        sx={{ display: "grid", flexShrink: 0, color: "text.secondary" }}
      >
        {action}
      </Box>
    </ButtonBase>
  )
}
