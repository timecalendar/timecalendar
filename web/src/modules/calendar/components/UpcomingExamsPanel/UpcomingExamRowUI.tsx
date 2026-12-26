import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { eventInterval, formatClassDate } from "../../business/dateHelpers"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"
import type { WorkspaceEvent } from "../../types"
import { countdownLabel } from "./upcomingExams"
import { useTranslation } from "react-i18next"

const ellipsis = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const

export type UpcomingExamRowUIProps = {
  event: WorkspaceEvent
  now: Date
  onOpen: () => void
  /** Absent when the exam cannot be dismissed. */
  onDismiss?: () => void
}

/** One upcoming exam: countdown, title and date, and its dismiss button. */
export function UpcomingExamRowUI({
  event,
  now,
  onOpen,
  onDismiss,
}: UpcomingExamRowUIProps) {
  const { t } = useTranslation("calendar")
  const { start } = eventInterval(event)
  return (
    <Box
      style={eventColorVars(event.color)}
      sx={[
        eventVarsSx,
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "flex",
            alignItems: "center",
            gap: 1,
            borderRadius: `${theme.design.radius.sm}px`,
            border: `1px solid ${palette.border.default}`,
            borderInlineStart: "3px solid var(--ev-accent)",
            bgcolor: palette.bg.surface,
            pr: 0.5,
          }
        },
      ]}
    >
      <ButtonBase
        onClick={onOpen}
        sx={{
          flex: 1,
          minWidth: 0,
          textAlign: "left",
          px: 2,
          py: 1.25,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 0.25,
        }}
      >
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "center", width: "100%", minWidth: 0 }}
        >
          <Box
            component="span"
            sx={{
              flexShrink: 0,
              px: 1,
              borderRadius: 1,
              fontSize: "0.6875rem",
              fontWeight: 750,
              lineHeight: "17px",
              fontVariantNumeric: "tabular-nums",
              bgcolor: "var(--ev-bg)",
              color: "var(--ev-fg)",
              border: "1px solid var(--ev-border)",
            }}
          >
            {countdownLabel(start, now, t)}
          </Box>
          <Typography variant="caption" sx={{ fontWeight: 700, ...ellipsis }}>
            {event.title}
          </Typography>
        </Stack>
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            fontSize: "0.7rem",
            width: "100%",
            ...ellipsis,
          }}
        >
          {format(start, "EEE d MMM 'à' HH:mm", { locale: fr })}
        </Typography>
      </ButtonBase>
      {onDismiss && (
        <Tooltip title={t("exams.notAnExam")}>
          <IconButton
            size="small"
            aria-label={t("exams.removeLabel", {
              title: event.title,
              date: formatClassDate(event),
            })}
            onClick={onDismiss}
            sx={{ color: "text.secondary" }}
          >
            <CloseRounded sx={{ fontSize: 15 }} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  )
}
