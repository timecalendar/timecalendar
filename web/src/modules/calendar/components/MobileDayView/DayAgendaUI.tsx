import WbSunnyOutlined from "@mui/icons-material/WbSunnyOutlined"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Fragment } from "react"
import { EmptyState } from "@timecalendar/design/components"
import { formatDayHeading, formatDayKey } from "../../business/dateHelpers"
import type { WorkspaceEvent } from "../../types"
import { AgendaEventCardUI } from "../AgendaEventCardUI"
import { WeekJumpButtonUI } from "../WeekJumpButtonUI"
import type { DayItem } from "./dayItems"
import { NowMarkerUI } from "./NowMarkerUI"
import { useTranslation } from "react-i18next"

export type DayAgendaUIProps = {
  date: Date
  now: Date
  items: readonly DayItem[]
  /** Index of the "now" marker, -1 for none. */
  nowIndex: number
  /** A week with courses to offer when the day is empty. */
  jumpTarget: Date | null
  showCalendar: boolean
  onSelectEvent: (event: WorkspaceEvent) => void
  onJump: (date: Date) => void
}

const isOngoing = (event: WorkspaceEvent, now: Date) =>
  !event.allDay && new Date(event.start) <= now && now < new Date(event.end)

/** One day's courses as cards, with the "now" marker on today. */
export function DayAgendaUI({
  date,
  now,
  items,
  nowIndex,
  jumpTarget,
  showCalendar,
  onSelectEvent,
  onJump,
}: DayAgendaUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Box
      key={formatDayKey(date)}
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
        {formatDayHeading(date, now)}
      </Typography>
      {items.length === 0 ? (
        <EmptyState
          size="compact"
          icon={<WbSunnyOutlined />}
          title={t("dayView.emptyTitle")}
          description={t("dayView.emptyDescription")}
          action={
            jumpTarget && (
              <WeekJumpButtonUI
                target={jumpTarget}
                anchorDate={date}
                onJump={onJump}
              />
            )
          }
        />
      ) : (
        <Stack spacing={2}>
          {items.map(({ event, start, end }, index) => (
            <Fragment key={event.key}>
              {index === nowIndex && <NowMarkerUI now={now} />}
              <AgendaEventCardUI
                event={event}
                start={start}
                end={end}
                onSelect={onSelectEvent}
                showCalendar={showCalendar}
                ongoing={isOngoing(event, now)}
              />
            </Fragment>
          ))}
          {nowIndex === items.length && <NowMarkerUI now={now} />}
        </Stack>
      )}
    </Box>
  )
}
