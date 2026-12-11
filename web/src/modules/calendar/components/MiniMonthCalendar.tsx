import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import {
  addDays,
  addMonths,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
} from "date-fns"
import { fr } from "date-fns/locale"
import { useMemo, useState } from "react"
import {
  busyDayKeys,
  formatDayKey,
  formatMonthTitle,
  startOfCalendarWeek,
  weekRange,
  weekdayShortLabels,
} from "../helpers/dateHelpers"
import type { WorkspaceEvent } from "../types"

export type MiniMonthCalendarProps = {
  anchorDate: Date
  now: Date
  events: readonly WorkspaceEvent[]
  onSelectDate: (date: Date) => void
}

/**
 * A Monday-first month grid: today ringed, the active week tinted, a dot under
 * days with courses. Remount it (key) to follow the anchor to another month.
 */
export function MiniMonthCalendar({
  anchorDate,
  now,
  events,
  onSelectDate,
}: MiniMonthCalendarProps) {
  const [month, setMonth] = useState(() => startOfMonth(anchorDate))
  const monthTime = month.getTime()
  const gridStart = startOfCalendarWeek(month)
  const activeWeek = weekRange(anchorDate)

  const busyDays = useMemo(
    () => busyDayKeys(events, startOfCalendarWeek(new Date(monthTime)), 42),
    [events, monthTime],
  )

  const labels = weekdayShortLabels(now)

  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: "center", mb: 1, pl: 2 }}>
        <Typography
          variant="label"
          component="h2"
          aria-live="polite"
          sx={{ flex: 1 }}
        >
          {formatMonthTitle(month)}
        </Typography>
        <IconButton
          size="small"
          aria-label="Mois précédent"
          onClick={() => setMonth((current) => addMonths(current, -1))}
        >
          <ChevronLeftRounded fontSize="small" />
        </IconButton>
        <IconButton
          size="small"
          aria-label="Mois suivant"
          onClick={() => setMonth((current) => addMonths(current, 1))}
        >
          <ChevronRightRounded fontSize="small" />
        </IconButton>
      </Stack>
      <Box
        role="grid"
        aria-label={formatMonthTitle(month)}
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          rowGap: 0.5,
        }}
      >
        <Box role="row" sx={{ display: "contents" }}>
          {labels.map((label) => (
            <Box
              key={label}
              role="columnheader"
              sx={{
                textAlign: "center",
                fontSize: "0.6875rem",
                fontWeight: 650,
                color: "text.secondary",
                py: 1,
              }}
            >
              {label}
            </Box>
          ))}
        </Box>
        {Array.from({ length: 6 }, (_, row) => (
          <Box role="row" key={row} sx={{ display: "contents" }}>
            {Array.from({ length: 7 }, (_, column) => {
              const date = addDays(gridStart, row * 7 + column)
              const inMonth = isSameMonth(date, month)
              const today = isSameDay(date, now)
              const selected = isSameDay(date, anchorDate)
              const inActiveWeek =
                date >= activeWeek.start && date < activeWeek.end
              const busy = busyDays.has(formatDayKey(date))
              return (
                <Box
                  role="gridcell"
                  key={column}
                  aria-selected={selected}
                  sx={(theme) => {
                    const { palette } = theme.vars ?? theme
                    return {
                      display: "flex",
                      justifyContent: "center",
                      backgroundColor: inActiveWeek
                        ? palette.bg.sunken
                        : "transparent",
                      borderStartStartRadius: column === 0 ? 8 : 0,
                      borderEndStartRadius: column === 0 ? 8 : 0,
                      borderStartEndRadius: column === 6 ? 8 : 0,
                      borderEndEndRadius: column === 6 ? 8 : 0,
                    }
                  }}
                >
                  <ButtonBase
                    onClick={() => onSelectDate(date)}
                    aria-label={format(date, "EEEE d MMMM yyyy", {
                      locale: fr,
                    })}
                    aria-current={today ? "date" : undefined}
                    sx={(theme) => {
                      const { palette } = theme.vars ?? theme
                      return {
                        position: "relative",
                        width: 30,
                        height: 30,
                        borderRadius: "50%",
                        fontSize: "0.75rem",
                        fontWeight: today || selected ? 750 : 500,
                        fontVariantNumeric: "tabular-nums",
                        color: selected
                          ? palette.fg.onAccent
                          : today
                            ? palette.accent.fg
                            : inMonth
                              ? palette.fg.default
                              : palette.fg.subtle,
                        backgroundColor: selected
                          ? palette.accent.default
                          : "transparent",
                        boxShadow:
                          today && !selected
                            ? `inset 0 0 0 1.5px ${palette.accent.default}`
                            : "none",
                        "&:hover": {
                          backgroundColor: selected
                            ? palette.accent.hover
                            : palette.border.subtle,
                        },
                        "&.Mui-focusVisible": {
                          outline: `2px solid ${palette.border.focus}`,
                          outlineOffset: 1,
                        },
                        "&::after": busy
                          ? {
                              content: '""',
                              position: "absolute",
                              bottom: 3,
                              left: "50%",
                              width: 3,
                              height: 3,
                              marginLeft: "-1.5px",
                              borderRadius: "50%",
                              backgroundColor: selected
                                ? palette.fg.onAccent
                                : palette.fg.subtle,
                            }
                          : {},
                      }
                    }}
                  >
                    {format(date, "d")}
                  </ButtonBase>
                </Box>
              )
            })}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
