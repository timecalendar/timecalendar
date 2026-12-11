"use client"

import { ChevronRight, Coffee, MapPin, User } from "lucide-react"
import { type TouchEvent, useRef } from "react"
import {
  eventCardStyle,
  eventPillStyle,
} from "@/modules/public-calendar/components/event-style.ts"
import {
  addDays,
  isSameDay,
  toDayKey,
} from "@/modules/public-calendar/helpers/dates.ts"
import {
  EVENT_KIND_LABELS,
  formatDuration,
  formatLongDay,
  formatTime,
  formatTimeRange,
  formatWeekdayNarrow,
} from "@/modules/public-calendar/helpers/format.ts"
import type { TimetableEvent } from "@/modules/public-calendar/helpers/types.ts"
import {
  eventsOnDay,
  isAllDayLane,
  weekDays,
} from "@/modules/public-calendar/helpers/week-layout.ts"

const coursCount = (count: number) =>
  count === 0 ? "aucun cours" : `${count} cours`

/** Minimum horizontal travel (px) that counts as a day swipe. */
const SWIPE_THRESHOLD_PX = 56

type Props = {
  weekStart: Date
  weekEvents: TimetableEvent[]
  selectedDay: Date
  now: Date
  onSelectDay: (day: Date) => void
  onSelectEvent: (event: TimetableEvent) => void
}

export function MobileAgenda({
  weekStart,
  weekEvents,
  selectedDay,
  now,
  onSelectDay,
  onSelectEvent,
}: Props) {
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const days = weekDays(weekStart)
  const dayEvents = eventsOnDay(weekEvents, selectedDay)
  const allDayEvents = dayEvents.filter(isAllDayLane)
  const timedEvents = dayEvents.filter((event) => !isAllDayLane(event))
  const isToday = isSameDay(selectedDay, now)
  // The "now" marker goes before the first event that has not started yet.
  const nowIndex = isToday
    ? timedEvents.findIndex((event) => event.start > now)
    : -1
  const showNowAtEnd =
    isToday &&
    nowIndex === -1 &&
    timedEvents.length > 0 &&
    timedEvents.every((event) => event.end <= now)

  const handleTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0]
    touchStart.current = { x: touch.clientX, y: touch.clientY }
  }
  const handleTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    const touch = event.changedTouches[0]
    if (!start || !touch) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) < Math.abs(dy) * 1.5)
      return
    onSelectDay(addDays(selectedDay, dx < 0 ? 1 : -1))
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        className="grid grid-cols-7 gap-1.5 rounded-3xl bg-white p-2 shadow-sm ring-1 ring-black/5"
        role="group"
        aria-label="Jours de la semaine"
      >
        {days.map((day) => {
          const selected = isSameDay(day, selectedDay)
          const today = isSameDay(day, now)
          const count = eventsOnDay(weekEvents, day).length
          return (
            <button
              key={toDayKey(day)}
              type="button"
              aria-pressed={selected}
              aria-label={`${formatLongDay(day)}, ${coursCount(count)}`}
              onClick={() => onSelectDay(day)}
              className={`flex flex-col items-center gap-0.5 rounded-2xl py-2 transition focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none ${
                selected
                  ? "bg-brand-dark text-white shadow-md shadow-brand/30"
                  : today
                    ? "bg-brand/10 text-brand-dark"
                    : "text-gray-700 active:bg-gray-100"
              }`}
            >
              <span
                className={`text-[11px] font-medium ${selected ? "text-white/90" : today ? "text-brand-dark" : "text-gray-500"}`}
              >
                {formatWeekdayNarrow(day)}
              </span>
              <span className="text-base font-semibold tabular-nums">
                {day.getDate()}
              </span>
              <span
                className={`size-1.5 rounded-full ${count === 0 ? "bg-transparent" : selected ? "bg-white" : "bg-brand"}`}
                aria-hidden
              />
            </button>
          )
        })}
      </div>

      <section
        className="min-h-[50vh] touch-pan-y"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="mb-3 flex items-baseline justify-between px-1">
          <h2
            className="text-lg font-semibold text-gray-900"
            aria-live="polite"
          >
            {isToday ? "Aujourd’hui" : formatLongDay(selectedDay)}
          </h2>
          <span className="text-sm text-gray-500">
            {isToday
              ? formatLongDay(selectedDay)
              : coursCount(dayEvents.length)}
          </span>
        </div>

        {allDayEvents.length > 0 ? (
          <div className="mb-3 flex flex-wrap gap-2">
            {allDayEvents.map((event) => (
              <button
                key={event.uid}
                type="button"
                onClick={() => onSelectEvent(event)}
                className="max-w-full truncate rounded-full border-l-4 px-3 py-1.5 text-xs font-semibold"
                style={eventCardStyle(event.color)}
              >
                {event.allDay
                  ? "Journée"
                  : formatTimeRange(event.start, event.end)}{" "}
                · {event.title}
              </button>
            ))}
          </div>
        ) : null}

        {timedEvents.length === 0 && allDayEvents.length === 0 ? (
          <div className="flex flex-col items-center rounded-3xl bg-white px-6 py-12 text-center shadow-sm ring-1 ring-black/5">
            <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
              <Coffee className="size-7" aria-hidden />
            </div>
            <p className="font-semibold text-gray-900">Aucun cours ce jour</p>
            <p className="mt-1 text-sm text-gray-500">
              Glissez pour voir les autres jours.
            </p>
          </div>
        ) : (
          <ol className="relative flex flex-col gap-3">
            {timedEvents.map((event, index) => (
              <li key={event.uid} className="flex flex-col gap-3">
                {index === nowIndex ? <NowMarker now={now} /> : null}
                <AgendaItem
                  event={event}
                  now={now}
                  dimIfPast={isToday}
                  onSelect={onSelectEvent}
                />
              </li>
            ))}
            {showNowAtEnd ? (
              <li>
                <NowMarker now={now} />
              </li>
            ) : null}
          </ol>
        )}
      </section>
    </div>
  )
}

function NowMarker({ now }: { now: Date }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-right text-xs font-semibold text-brand-dark tabular-nums">
        <span className="sr-only">Maintenant, </span>
        {formatTime(now)}
      </span>
      <span
        className="size-2.5 rounded-full bg-brand ring-4 ring-brand/15"
        aria-hidden
      />
      <span className="h-0.5 flex-1 rounded-full bg-brand" aria-hidden />
    </div>
  )
}

function AgendaItem({
  event,
  now,
  dimIfPast,
  onSelect,
}: {
  event: TimetableEvent
  now: Date
  /** Fade events that already ended — only meaningful on today. */
  dimIfPast: boolean
  onSelect: (event: TimetableEvent) => void
}) {
  const ongoing = event.start <= now && event.end > now
  const past = dimIfPast && event.end <= now
  return (
    <div className={`flex gap-3 ${past ? "opacity-60" : ""}`}>
      <div className="flex w-12 shrink-0 flex-col items-end pt-3 tabular-nums">
        <span className="text-sm font-semibold text-gray-900">
          {formatTime(event.start)}
        </span>
        <span className="text-xs text-gray-500">{formatTime(event.end)}</span>
      </div>
      <button
        type="button"
        onClick={() => onSelect(event)}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border-l-4 bg-white px-3.5 py-3 text-left shadow-sm ring-1 ring-black/5 transition active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
        style={{ borderLeftColor: event.color }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase"
              style={eventPillStyle(event.color)}
            >
              {EVENT_KIND_LABELS[event.kind]}
            </span>
            {ongoing ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-brand-dark px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                <span className="size-1.5 animate-pulse rounded-full bg-white" />
                En cours
              </span>
            ) : (
              <span className="text-[11px] text-gray-500">
                {formatDuration(event.start, event.end)}
              </span>
            )}
          </div>
          <p className="line-clamp-2 leading-snug font-semibold text-gray-900">
            {event.title}
          </p>
          {event.location || event.teachers.length > 0 ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
              {event.location ? (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <MapPin className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{event.location}</span>
                </span>
              ) : null}
              {event.teachers.length > 0 ? (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <User className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{event.teachers.join(", ")}</span>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <ChevronRight className="size-4 shrink-0 text-gray-300" aria-hidden />
      </button>
    </div>
  )
}
