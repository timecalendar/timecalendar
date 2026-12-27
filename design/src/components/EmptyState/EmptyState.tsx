import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ElementType, ReactNode } from "react"
import { SymbolTile, type SymbolTone } from "../SymbolTile/SymbolTile"

export type EmptyStateProps = {
  icon?: ReactNode
  /** How things are: the colour of the icon. */
  tone?: SymbolTone
  title: string
  description?: ReactNode
  /** A call to action, usually an AppButton. */
  action?: ReactNode
  titleComponent?: ElementType
  /** `sheet` opens a sheet: no space of its own around it. */
  size?: "default" | "compact" | "sheet"
}

export const EmptyState = ({
  icon,
  tone,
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
        ...(size !== "sheet" && {
          paddingBlock: compact ? 6 : 12,
          paddingInline: compact ? 4 : 6,
        }),
      }}
    >
      {icon && (
        <SymbolTile
          icon={icon}
          tone={tone}
          size={compact ? "compact" : "default"}
        />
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
