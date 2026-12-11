import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import { formatCountdown, formatTimeRange } from "../helpers/dateHelpers"
import { eventColorVars, eventVarsSx } from "../helpers/eventStyle"
import type { WorkspaceEvent } from "../types"

/** The next timed, non-canceled course after `now` (events are sorted by start). */
export function findNextCourse(
  events: readonly WorkspaceEvent[],
  now: Date,
): WorkspaceEvent | null {
  const nowIso = now.toISOString()
  return (
    events.find(
      (event) => !event.allDay && !event.canceled && event.start > nowIso,
    ) ?? null
  )
}

/** "Prochain cours": the countdown to the next course, opens its details. */
export function NextCourseCard({
  event,
  now,
  onOpen,
}: {
  event: WorkspaceEvent
  now: Date
  onOpen: (event: WorkspaceEvent) => void
}) {
  const start = new Date(event.start)
  return (
    <ButtonBase
      onClick={() => onOpen(event)}
      style={eventColorVars(event.color)}
      sx={[
        eventVarsSx,
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "block",
            width: "100%",
            textAlign: "start",
            fontFamily: theme.typography.fontFamily,
            p: 3,
            borderRadius: `${theme.design.radius.md}px`,
            border: "1px solid",
            borderColor: palette.border.default,
            backgroundColor: palette.bg.surface,
            "&:hover": { borderColor: palette.border.strong },
            "&.Mui-focusVisible": {
              outline: `2px solid ${palette.border.focus}`,
              outlineOffset: 2,
            },
          }
        },
      ]}
    >
      <Typography
        variant="caption"
        component="p"
        sx={{ color: "text.secondary", fontWeight: 650 }}
      >
        Prochain cours
      </Typography>
      <Box sx={{ display: "flex", gap: 2, mt: 1.5 }}>
        <Box
          aria-hidden
          sx={{ width: 3, borderRadius: 3, bgcolor: "var(--ev-accent)" }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="body2"
            sx={{
              fontWeight: 700,
              lineHeight: 1.3,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {event.title}
          </Typography>
          <Typography
            variant="caption"
            component="p"
            sx={{ color: "accent.fg", fontWeight: 700 }}
          >
            {formatCountdown(start, now)}
          </Typography>
          <Typography
            variant="caption"
            component="p"
            sx={{
              color: "text.secondary",
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              columnGap: 1.5,
              "& > span": {
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
                "& > svg": { fontSize: 13 },
              },
            }}
          >
            <span>{formatTimeRange(start, new Date(event.end))}</span>
            {event.location && (
              <span>
                <PlaceOutlined aria-hidden />
                {event.location}
              </span>
            )}
          </Typography>
        </Box>
      </Box>
    </ButtonBase>
  )
}
