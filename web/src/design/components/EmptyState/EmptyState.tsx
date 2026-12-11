import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ElementType, ReactNode } from "react"

export type EmptyStateProps = {
  icon?: ReactNode
  title: string
  description?: ReactNode
  /** A call to action, usually an AppButton. */
  action?: ReactNode
  titleComponent?: ElementType
  size?: "default" | "compact"
}

export const EmptyState = ({
  icon,
  title,
  description,
  action,
  titleComponent = "h2",
  size = "default",
}: EmptyStateProps) => {
  const compact = size === "compact"
  return (
    <Stack
      spacing={compact ? 2 : 4}
      sx={{
        alignItems: "center",
        textAlign: "center",
        maxWidth: compact ? 360 : 480,
        marginInline: "auto",
        paddingBlock: compact ? 6 : 12,
        paddingInline: compact ? 4 : 6,
      }}
    >
      {icon && (
        <Box
          aria-hidden
          sx={(theme) => {
            const { palette } = theme.vars ?? theme
            const tile = compact ? 40 : 56
            return {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: tile,
              height: tile,
              borderRadius: `${theme.design.radius.lg}px`,
              backgroundColor: palette.accent.subtle,
              color: palette.accent.fg,
              "& > svg": { fontSize: compact ? 20 : 28 },
            }
          }}
        >
          {icon}
        </Box>
      )}
      <Stack spacing={compact ? 1 : 2}>
        <Typography
          variant={compact ? "title" : "h3"}
          component={titleComponent}
        >
          {title}
        </Typography>
        {description && (
          <Typography
            component="div"
            variant={compact ? "body2" : "body1"}
            sx={{ color: "text.secondary" }}
          >
            {description}
          </Typography>
        )}
      </Stack>
      {action}
    </Stack>
  )
}
