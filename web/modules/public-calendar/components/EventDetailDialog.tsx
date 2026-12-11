"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"
import {
  CalendarDays,
  CalendarPlus,
  Clock,
  MapPin,
  Tag,
  Users,
  X,
} from "lucide-react"
import type { ReactNode } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { eventPillStyle } from "@/modules/public-calendar/components/event-style.ts"
import { isSameDay } from "@/modules/public-calendar/helpers/dates.ts"
import {
  EVENT_KIND_LABELS,
  formatDuration,
  formatLongDayWithYear,
  formatTime,
  formatTimeRange,
} from "@/modules/public-calendar/helpers/format.ts"
import type { TimetableEvent } from "@/modules/public-calendar/helpers/types.ts"

type Props = {
  /** Kept while the dialog animates closed, so its content does not vanish. */
  event: TimetableEvent | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDownload: (event: TimetableEvent) => void
}

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500">
        {icon}
      </div>
      <div className="min-w-0 flex-1 self-center text-sm text-gray-700">
        {children}
      </div>
    </div>
  )
}

function dateLabel(event: TimetableEvent): string {
  if (event.allDay) {
    const lastDay = new Date(
      Math.max(event.end.getTime() - 1, event.start.getTime()),
    )
    return isSameDay(event.start, lastDay)
      ? formatLongDayWithYear(event.start)
      : `Du ${formatLongDayWithYear(event.start)} au ${formatLongDayWithYear(lastDay)}`
  }
  if (!isSameDay(event.start, new Date(event.end.getTime() - 1))) {
    return `Du ${formatLongDayWithYear(event.start)} à ${formatTime(event.start)} au ${formatLongDayWithYear(event.end)} à ${formatTime(event.end)}`
  }
  return formatLongDayWithYear(event.start)
}

const spansSeveralDays = (event: TimetableEvent) =>
  !isSameDay(event.start, new Date(event.end.getTime() - 1))

export function EventDetailDialog({
  event,
  open,
  onOpenChange,
  onDownload,
}: Props) {
  return (
    <Dialog open={open && event !== null} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden overflow-y-auto rounded-3xl border-0 p-0 sm:max-w-md"
      >
        {event ? (
          <>
            <div
              className="h-2 w-full"
              style={{ backgroundColor: event.color }}
            />
            <div className="flex flex-col gap-5 p-6">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <span
                    className="mb-2 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase"
                    style={eventPillStyle(event.color)}
                  >
                    {EVENT_KIND_LABELS[event.kind]}
                  </span>
                  <DialogTitle className="text-xl leading-snug font-semibold text-gray-900">
                    {event.title}
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Détails du cours
                  </DialogDescription>
                </div>
                <DialogPrimitive.Close
                  className="-mt-1 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-700 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
                  aria-label="Fermer"
                >
                  <X className="size-5" aria-hidden />
                </DialogPrimitive.Close>
              </div>

              <div className="flex flex-col gap-3">
                <Row icon={<CalendarDays className="size-4" aria-hidden />}>
                  {dateLabel(event)}
                </Row>
                {!event.allDay ? (
                  <Row icon={<Clock className="size-4" aria-hidden />}>
                    {spansSeveralDays(event) ? (
                      <span className="font-medium text-gray-900">
                        {formatDuration(event.start, event.end)}
                      </span>
                    ) : (
                      <>
                        <span className="font-medium text-gray-900 tabular-nums">
                          {formatTimeRange(event.start, event.end)}
                        </span>
                        <span className="text-gray-500">
                          {" "}
                          · {formatDuration(event.start, event.end)}
                        </span>
                      </>
                    )}
                  </Row>
                ) : null}
                {event.location ? (
                  <Row icon={<MapPin className="size-4" aria-hidden />}>
                    {event.location}
                  </Row>
                ) : null}
                {event.teachers.length > 0 ? (
                  <Row icon={<Users className="size-4" aria-hidden />}>
                    {event.teachers.join(", ")}
                  </Row>
                ) : null}
                {event.tags.length > 0 ? (
                  <Row icon={<Tag className="size-4" aria-hidden />}>
                    <span className="flex flex-wrap gap-1.5">
                      {event.tags.map((tag) => (
                        <span
                          key={tag.name}
                          className="rounded-full px-2 py-0.5 text-xs font-medium"
                          style={eventPillStyle(tag.color)}
                        >
                          {tag.name}
                        </span>
                      ))}
                    </span>
                  </Row>
                ) : null}
              </div>

              {event.description ? (
                <div className="rounded-2xl bg-gray-50 p-4 text-sm leading-relaxed whitespace-pre-line text-gray-600">
                  {event.description}
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => onDownload(event)}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-dark text-sm font-medium text-white shadow-sm transition hover:bg-brand-darker focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                <CalendarPlus className="size-4" aria-hidden />
                Ajouter au calendrier (.ics)
              </button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
