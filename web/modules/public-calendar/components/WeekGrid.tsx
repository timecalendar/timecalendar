"use client"

import { MapPin, User } from "lucide-react"
import {
  eventCardStyle,
  eventPillStyle,
} from "@/modules/public-calendar/components/event-style.ts"
import {
  isSameDay,
  minuteOfDay,
  toDayKey,
} from "@/modules/public-calendar/helpers/dates.ts"
import {
  EVENT_KIND_LABELS,
  formatTime,
  formatTimeRange,
  formatWeekdayShort,
} from "@/modules/public-calendar/helpers/format.ts"
import type { TimetableEvent } from "@/modules/public-calendar/helpers/types.ts"
import {
  eventsOnDay,
  type GridBounds,
  isAllDayLane,
  layoutDay,
  type PositionedSegment,
} from "@/modules/public-calendar/helpers/week-layout.ts"

const HOUR_HEIGHT_PX = 60
const PX_PER_MINUTE = HOUR_HEIGHT_PX / 60
/** Below this height a block only shows its title and start time. */
const COMPACT_HEIGHT_PX = 44

type Props = {
  days: Date[]
  events: TimetableEvent[]
  bounds: GridBounds
  now: Date
  onSelectEvent: (event: TimetableEvent) => void
}

export function WeekGrid({ days, events, bounds, now, onSelectEvent }: Props) {
  const totalMinutes = bounds.endMinute - bounds.startMinute
  const height = totalMinutes * PX_PER_MINUTE
  const columnTemplate = `3.5rem repeat(${days.length}, minmax(0, 1fr))`
  const allDayByDay = days.map((day) =>
    eventsOnDay(events, day).filter(isAllDayLane),
  )
  const hasAllDay = allDayByDay.some((list) => list.length > 0)

  const hourMarks: number[] = []
  for (
    let minute = Math.ceil(bounds.startMinute / 60) * 60;
    minute <= bounds.endMinute;
    minute += 60
  ) {
    hourMarks.push(minute)
  }
  const halfHourMarks: number[] = []
  for (
    let minute = Math.ceil(bounds.startMinute / 30) * 30;
    minute <= bounds.endMinute;
    minute += 30
  ) {
    if (minute % 60 !== 0) halfHourMarks.push(minute)
  }

  const nowMinute = minuteOfDay(now)
  const nowVisible =
    days.some((day) => isSameDay(day, now)) &&
    nowMinute >= bounds.startMinute &&
    nowMinute <= bounds.endMinute
  const nowTop = (nowMinute - bounds.startMinute) * PX_PER_MINUTE

  return (
    <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/5">
      {/* Day headers */}
      <div
        className="grid border-b border-gray-100"
        style={{ gridTemplateColumns: columnTemplate }}
      >
        <div />
        {days.map((day) => {
          const isToday = isSameDay(day, now)
          return (
            <div
              key={toDayKey(day)}
              className="flex flex-col items-center gap-1 py-3"
              aria-current={isToday ? "date" : undefined}
            >
              <span
                className={`text-xs font-medium tracking-wide uppercase ${isToday ? "text-brand-dark" : "text-gray-500"}`}
              >
                {formatWeekdayShort(day)}
              </span>
              <span
                className={`flex size-9 items-center justify-center rounded-full text-lg font-semibold tabular-nums ${isToday ? "bg-brand-dark text-white shadow-sm" : "text-gray-800"}`}
              >
                {day.getDate()}
              </span>
            </div>
          )
        })}
      </div>

      {/* All-day row */}
      {hasAllDay ? (
        <div
          className="grid border-b border-gray-100 bg-gray-50/60"
          style={{ gridTemplateColumns: columnTemplate }}
        >
          <div className="flex items-center justify-end pr-2 text-[10px] font-medium text-gray-500 uppercase">
            Journée
          </div>
          {allDayByDay.map((list, index) => (
            <div
              key={toDayKey(days[index])}
              className="flex min-w-0 flex-col gap-1 border-l border-gray-100 p-1"
            >
              {list.map((event) => (
                <button
                  key={event.uid}
                  type="button"
                  onClick={() => onSelectEvent(event)}
                  className="truncate rounded-md border-l-[3px] px-2 py-1 text-left text-xs font-medium transition hover:brightness-95 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
                  style={eventCardStyle(event.color)}
                >
                  {event.title}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      {/* Time grid */}
      <div
        className="relative grid"
        style={{ gridTemplateColumns: columnTemplate, height }}
      >
        {/* Hour labels */}
        <div className="relative">
          {hourMarks
            .filter(
              (minute) =>
                minute > bounds.startMinute && minute < bounds.endMinute,
            )
            .map((minute) => (
              <span
                key={minute}
                className="absolute right-2 -translate-y-1/2 text-[11px] font-medium text-gray-500 tabular-nums"
                style={{ top: (minute - bounds.startMinute) * PX_PER_MINUTE }}
              >
                {String(minute / 60).padStart(2, "0")}:00
              </span>
            ))}
          {nowVisible ? (
            <span
              className="absolute right-1 z-20 -translate-y-1/2 rounded-full bg-brand-dark px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums"
              style={{ top: nowTop }}
            >
              {formatTime(now)}
            </span>
          ) : null}
        </div>

        {/* Gridlines */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 left-14"
          aria-hidden
        >
          {hourMarks.map((minute) => (
            <div
              key={minute}
              className="absolute inset-x-0 border-t border-gray-100"
              style={{ top: (minute - bounds.startMinute) * PX_PER_MINUTE }}
            />
          ))}
          {halfHourMarks.map((minute) => (
            <div
              key={minute}
              className="absolute inset-x-0 border-t border-dashed border-gray-100/80"
              style={{ top: (minute - bounds.startMinute) * PX_PER_MINUTE }}
            />
          ))}
        </div>

        {days.map((day) => {
          const isToday = isSameDay(day, now)
          const segments = layoutDay(eventsOnDay(events, day), day).filter(
            (segment) =>
              segment.endMinute > bounds.startMinute &&
              segment.startMinute < bounds.endMinute,
          )
          return (
            <div
              key={toDayKey(day)}
              className={`relative border-l border-gray-100 ${isToday ? "bg-brand/[0.03]" : ""}`}
            >
              {segments.map((segment) => (
                <EventBlock
                  key={segment.event.uid}
                  segment={segment}
                  bounds={bounds}
                  isPast={isToday && segment.event.end <= now}
                  onSelect={onSelectEvent}
                />
              ))}
              {isToday && nowVisible ? (
                <div
                  className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
                  style={{ top: nowTop }}
                  aria-hidden
                >
                  <span className="-ml-1.5 size-3 rounded-full bg-brand ring-2 ring-white" />
                  <span className="h-0.5 flex-1 bg-brand" />
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function EventBlock({
  segment,
  bounds,
  isPast,
  onSelect,
}: {
  segment: PositionedSegment
  bounds: GridBounds
  isPast: boolean
  onSelect: (event: TimetableEvent) => void
}) {
  const { event } = segment
  const start = Math.max(segment.startMinute, bounds.startMinute)
  const end = Math.min(segment.endMinute, bounds.endMinute)
  const top = (start - bounds.startMinute) * PX_PER_MINUTE
  const height = Math.max((end - start) * PX_PER_MINUTE - 2, 20)
  const compact = height < COMPACT_HEIGHT_PX
  const widthPercent = (segment.span / segment.columns) * 100
  const leftPercent = (segment.column / segment.columns) * 100
  const narrow = segment.span / segment.columns < 0.5

  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      className={`group absolute flex flex-col gap-0.5 overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:z-10 hover:shadow-md focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none ${isPast ? "opacity-60 hover:opacity-100" : ""}`}
      style={{
        ...eventCardStyle(event.color),
        top: top + 1,
        height,
        left: `calc(${leftPercent}% + 2px)`,
        width: `calc(${widthPercent}% - 4px)`,
      }}
      aria-label={`${event.title}, ${formatTimeRange(event.start, event.end)}${event.location ? `, ${event.location}` : ""}`}
    >
      <span
        className={`text-xs leading-tight font-semibold ${compact ? "truncate" : narrow ? "line-clamp-3 hyphens-auto [overflow-wrap:anywhere]" : "line-clamp-2 hyphens-auto"}`}
      >
        {compact ? `${formatTime(event.start)} · ` : ""}
        {event.title}
      </span>
      {!compact ? (
        <span className="truncate text-[11px] font-medium opacity-80 tabular-nums">
          {narrow
            ? formatTime(event.start)
            : `${formatTimeRange(event.start, event.end)} · ${EVENT_KIND_LABELS[event.kind]}`}
        </span>
      ) : null}
      {!compact && !narrow && height >= 72 && event.location ? (
        <span
          className="inline-flex max-w-full items-center gap-1 self-start truncate rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
          style={eventPillStyle(event.color)}
        >
          <MapPin className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{event.location}</span>
        </span>
      ) : null}
      {!compact && !narrow && height >= 96 && event.teachers.length > 0 ? (
        <span className="inline-flex min-w-0 items-center gap-1 text-[11px] opacity-80">
          <User className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{event.teachers.join(", ")}</span>
        </span>
      ) : null}
    </button>
  )
}
