import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { useTranslation } from "react-i18next"
import { eventInterval, formatTimeRange } from "../../business/dateHelpers"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"
import type { WorkspaceEvent } from "../../types"

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1)

export type SearchResultUIProps = {
  id: string
  event: WorkspaceEvent
  selected: boolean
  showCalendar: boolean
  onHover: () => void
  onPick: () => void
}

/** One option of the palette: colour dot, title, when and where, calendar. */
export function SearchResultUI({
  id,
  event,
  selected,
  showCalendar,
  onHover,
  onPick,
}: SearchResultUIProps) {
  const { t } = useTranslation("calendar")
  const { start, end } = eventInterval(event)
  const when = `${capitalize(format(start, "EEE d MMM", { locale: fr }))}, ${
    event.allDay ? t("search.allDay") : formatTimeRange(start, end)
  }`
  const teacherText = event.teachers.join(", ")
  return (
    <Box
      component="li"
      id={id}
      role="option"
      aria-selected={selected}
      onMouseMove={selected ? undefined : onHover}
      onClick={onPick}
      style={eventColorVars(event.color)}
      sx={[
        eventVarsSx,
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "grid",
            gridTemplateColumns: "10px 1fr auto",
            columnGap: 3,
            alignItems: "center",
            px: 3,
            py: 2,
            borderRadius: `${theme.design.radius.md}px`,
            cursor: "pointer",
            "&[aria-selected='true']": { bgcolor: palette.bg.sunken },
            "& .tc-search-dot": {
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: "var(--ev-accent)",
            },
          }
        },
      ]}
    >
      <span className="tc-search-dot" aria-hidden />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          variant="body2"
          sx={{
            fontWeight: 700,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            textDecoration: event.canceled ? "line-through" : undefined,
          }}
        >
          {event.title}
        </Typography>
        <Typography
          variant="caption"
          component="p"
          sx={{
            color: "text.secondary",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {when}
          {event.location && (
            <>
              {", "}
              <PlaceOutlined
                aria-hidden
                sx={{ fontSize: 12, verticalAlign: "-2px", mr: 0.5 }}
              />
              {event.location}
            </>
          )}
          {teacherText && `, ${teacherText}`}
          {event.canceled && ` ${t("search.canceled")}`}
        </Typography>
      </Box>
      {showCalendar ? (
        <Box
          component="span"
          style={eventColorVars(event.calendarColor)}
          sx={[
            eventVarsSx,
            {
              maxWidth: 140,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              px: 2,
              borderRadius: 999,
              fontSize: "0.6875rem",
              fontWeight: 700,
              lineHeight: "20px",
              color: "var(--ev-fg)",
              backgroundColor: "var(--ev-bg)",
              border: "1px solid var(--ev-border)",
            },
          ]}
        >
          {event.calendarName}
        </Box>
      ) : (
        <span />
      )}
    </Box>
  )
}
