import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { AppButton, StatusBadge } from "@timecalendar/design/components"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { formatClassDate } from "../../business/dateHelpers"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"
import type { TaskGroup } from "../../business/taskList"

export type TaskGroupUIProps = {
  group: TaskGroup
  /** Absent while its class cannot be opened. */
  onOpen?: () => void
  /** Rows, each a list item. */
  children: ReactNode
}

/** A class or an event of the page, with its tasks. */
export function TaskGroupUI({ group, onOpen, children }: TaskGroupUIProps) {
  const { t } = useTranslation("calendar")
  const titleId = useId()
  const { title, color, event } = group
  const date = formatClassDate(group)
  return (
    <Box
      style={color ? eventColorVars(color) : undefined}
      sx={[
        color ? eventVarsSx : {},
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            borderRadius: `${theme.design.radius.md}px`,
            border: `1px solid ${palette.border.default}`,
            borderInlineStart: `3px solid ${color ? "var(--ev-accent)" : palette.border.strong}`,
            bgcolor: palette.bg.surface,
            px: 3,
            py: 2,
          }
        },
      ]}
    >
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            id={titleId}
            component="h4"
            variant="body2"
            sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
          >
            {title}
          </Typography>
          <Typography
            variant="caption"
            component="p"
            sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
          >
            {date}
          </Typography>
        </Box>
        {event?.isHidden && <StatusBadge label={t("tasks.hidden")} />}
        {onOpen && (
          <AppButton
            size="small"
            variant="text"
            aria-label={t("tasks.openLabel", { title, date })}
            onClick={onOpen}
            sx={{ flexShrink: 0 }}
          >
            {t("tasks.open")}
          </AppButton>
        )}
      </Box>
      <Box
        component="ul"
        aria-labelledby={titleId}
        sx={{ listStyle: "none", m: 0, p: 0 }}
      >
        {children}
      </Box>
    </Box>
  )
}
