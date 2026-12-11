import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import WbSunnyOutlined from "@mui/icons-material/WbSunnyOutlined"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { addDays, format, isSameDay } from "date-fns"
import { fr } from "date-fns/locale"
import { Fragment, useMemo, useRef, type TouchEvent } from "react"
import { EmptyState } from "@/design/components"
import {
  busyDayKeys,
  eventInterval,
  findWeekWithEvents,
  formatDayHeading,
  formatDayKey,
  formatTime,
  overlaps,
  startOfCalendarWeek,
  weekRange,
} from "../helpers/dateHelpers"
import type { WorkspaceEvent } from "../types"
import { AgendaEventCard } from "./AgendaEventCard"
import { WeekJumpButton } from "./WeekJumpButton"

export type MobileDayViewProps = {
  events: readonly WorkspaceEvent[]
  anchorDate: Date
  now: Date
  onSelectDate: (date: Date) => void
  onSelectEvent: (event: WorkspaceEvent) => void
  showCalendar: boolean
}

const SWIPE_DISTANCE = 56

/** The phone layout: a Monday–Sunday strip over the selected day's timeline. */
export function MobileDayView({
  events,
  anchorDate,
  now,
  onSelectDate,
  onSelectEvent,
  showCalendar,
}: MobileDayViewProps) {
  const week = weekRange(anchorDate)
  const weekStartTime = startOfCalendarWeek(anchorDate).getTime()

  const busyDays = useMemo(
    () => busyDayKeys(events, new Date(weekStartTime), 7),
    [events, weekStartTime],
  )

  const dayStart = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate(),
  )
  const dayStartTime = dayStart.getTime()
  const items = useMemo(() => {
    const day = { start: new Date(dayStartTime), end: addDays(dayStartTime, 1) }
    return events
      .map((event) => ({ event, interval: eventInterval(event) }))
      .filter(({ interval }) => overlaps(interval, day))
      .map(({ event, interval }) => ({
        event,
        start: interval.start < day.start ? day.start : interval.start,
        end: interval.end > day.end ? day.end : interval.end,
      }))
      .sort(
        (a, b) =>
          Number(b.event.allDay) - Number(a.event.allDay) ||
          a.start.getTime() - b.start.getTime(),
      )
  }, [events, dayStartTime])

  const isToday = isSameDay(anchorDate, now)
  // The "now" marker goes before the first timed course still ahead.
  const nowIndex = isToday
    ? (() => {
        const index = items.findIndex(
          ({ event, start }) => !event.allDay && start > now,
        )
        return index === -1 ? items.length : index
      })()
    : -1

  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (event: TouchEvent) => {
    const point = event.touches[0]
    touch.current = point ? { x: point.clientX, y: point.clientY } : null
  }
  const onTouchEnd = (event: TouchEvent) => {
    const start = touch.current
    const point = event.changedTouches[0]
    touch.current = null
    if (!start || !point) return
    const dx = point.clientX - start.x
    const dy = point.clientY - start.y
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5)
      return
    onSelectDate(addDays(anchorDate, dx < 0 ? 1 : -1))
  }

  const jumpTarget =
    items.length === 0 ? findWeekWithEvents(events, anchorDate) : null

  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
      }}
    >
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          px: 1,
          py: 2,
          borderBottom: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <IconButton
          aria-label="Semaine précédente"
          onClick={() => onSelectDate(addDays(anchorDate, -7))}
          size="small"
        >
          <ChevronLeftRounded />
        </IconButton>
        <Box
          role="group"
          aria-label="Jours de la semaine"
          sx={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 0.5,
          }}
        >
          {Array.from({ length: 7 }, (_, index) => {
            const date = addDays(week.start, index)
            const selected = isSameDay(date, anchorDate)
            const today = isSameDay(date, now)
            const busy = busyDays.has(formatDayKey(date))
            return (
              <ButtonBase
                key={index}
                aria-pressed={selected}
                aria-current={today ? "date" : undefined}
                aria-label={`${format(date, "EEEE d MMMM", { locale: fr })}${busy ? ", cours prévus" : ""}`}
                onClick={() => onSelectDate(date)}
                sx={(theme) => {
                  const { palette } = theme.vars ?? theme
                  return {
                    flexDirection: "column",
                    gap: 0.5,
                    py: 1.5,
                    borderRadius: `${theme.design.radius.md}px`,
                    color: selected
                      ? palette.fg.onAccent
                      : today
                        ? palette.accent.fg
                        : palette.fg.default,
                    backgroundColor: selected
                      ? palette.accent.default
                      : "transparent",
                    "&.Mui-focusVisible": {
                      outline: `2px solid ${palette.border.focus}`,
                      outlineOffset: 1,
                    },
                  }
                }}
              >
                <Typography
                  component="span"
                  sx={{
                    fontSize: "0.6875rem",
                    fontWeight: 600,
                    opacity: 0.85,
                    textTransform: "capitalize",
                  }}
                >
                  {format(date, "EEEEE", { locale: fr })}
                </Typography>
                <Typography
                  component="span"
                  sx={{ fontSize: "1rem", fontWeight: 750, lineHeight: 1.1 }}
                >
                  {format(date, "d")}
                </Typography>
                <Box
                  aria-hidden
                  sx={{
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    bgcolor: busy
                      ? selected
                        ? "fg.onAccent"
                        : "accent.default"
                      : "transparent",
                  }}
                />
              </ButtonBase>
            )
          })}
        </Box>
        <IconButton
          aria-label="Semaine suivante"
          onClick={() => onSelectDate(addDays(anchorDate, 7))}
          size="small"
        >
          <ChevronRightRounded />
        </IconButton>
      </Stack>

      <Box
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        sx={{ flex: 1, overflowY: "auto", px: 4, py: 4, touchAction: "pan-y" }}
      >
        <Box
          key={formatDayKey(anchorDate)}
          sx={{
            "@keyframes tcDayIn": {
              from: { opacity: 0, transform: "translateY(6px)" },
              to: { opacity: 1, transform: "none" },
            },
            animation: "tcDayIn 180ms cubic-bezier(0.2, 0, 0, 1)",
            "@media (prefers-reduced-motion: reduce)": { animation: "none" },
          }}
        >
          <Typography component="h2" variant="title" sx={{ mb: 3 }}>
            {formatDayHeading(anchorDate, now)}
          </Typography>
          {items.length === 0 ? (
            <EmptyState
              size="compact"
              icon={<WbSunnyOutlined />}
              title="Pas de cours"
              description="Rien de prévu ce jour-là dans vos calendriers visibles."
              action={
                jumpTarget &&
                !isSameDay(jumpTarget, week.start) && (
                  <WeekJumpButton
                    target={jumpTarget}
                    anchorDate={anchorDate}
                    onJump={onSelectDate}
                  />
                )
              }
            />
          ) : (
            <Stack spacing={2}>
              {items.map(({ event, start, end }, index) => (
                <Fragment key={event.key}>
                  {index === nowIndex && <NowMarker now={now} />}
                  <AgendaEventCard
                    event={event}
                    start={start}
                    end={end}
                    onSelect={onSelectEvent}
                    showCalendar={showCalendar}
                    ongoing={
                      !event.allDay &&
                      new Date(event.start) <= now &&
                      now < new Date(event.end)
                    }
                  />
                </Fragment>
              ))}
              {nowIndex === items.length && <NowMarker now={now} />}
            </Stack>
          )}
        </Box>
      </Box>
    </Box>
  )
}

function NowMarker({ now }: { now: Date }) {
  return (
    <Box
      role="separator"
      aria-label={`Maintenant, ${formatTime(now)}`}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        color: "calendar.nowLine",
      }}
    >
      <Typography
        component="span"
        sx={{ fontSize: "0.75rem", fontWeight: 750, color: "accent.fg" }}
      >
        {formatTime(now)}
      </Typography>
      <Box
        sx={{
          position: "relative",
          flex: 1,
          height: 2,
          borderRadius: 1,
          bgcolor: "calendar.nowLine",
        }}
      >
        <Box
          sx={{
            position: "absolute",
            left: -4,
            top: -3,
            width: 8,
            height: 8,
            borderRadius: "50%",
            bgcolor: "calendar.nowLine",
          }}
        />
      </Box>
    </Box>
  )
}
