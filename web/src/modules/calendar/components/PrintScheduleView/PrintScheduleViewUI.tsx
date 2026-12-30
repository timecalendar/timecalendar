import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { memo, useMemo } from "react"
import {
  eventsByDay,
  formatDateRange,
  formatLongDate,
  formatTimeRange,
  viewRange,
} from "../../business/dateHelpers"
import type { CalendarViewMode, WorkspaceEvent } from "../../types"
import { PRINT_CSS, PRINT_ONLY_CLASS, printStyles } from "./printStyles"
import { useTranslation } from "react-i18next"
import { RepeatSymbol } from "@timecalendar/design/components"

// The printed timetable: a plain black-on-white list of the active week (or
// day), whatever the screen's colour scheme. It is always in the DOM, hidden on
// screen; `@media print` swaps it with the interactive page, so the browser's
// own print command (Ctrl+P) gets it too, not only the "Imprimer" button.

export type PrintScheduleViewUIProps = {
  title: string
  events: readonly WorkspaceEvent[]
  /** The day view prints the day; every other view prints the week. */
  view: CalendarViewMode
  anchorDate: Date
  /** Lists each course's calendar (several calendars are visible). */
  showCalendar?: boolean
}

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1)

/** The printout of the active week (or day), hidden on screen. */
export const PrintScheduleViewUI = memo(function PrintScheduleViewUI({
  title,
  events,
  view,
  anchorDate,
  showCalendar = false,
}: PrintScheduleViewUIProps) {
  const { t } = useTranslation("calendar")
  const range = useMemo(
    () => viewRange(view === "day" ? "day" : "week", anchorDate),
    [view, anchorDate],
  )
  const days = useMemo(
    () => eventsByDay(events, range).filter((day) => day.items.length > 0),
    [events, range],
  )
  const lastDay = new Date(range.end.getTime() - 1)
  const period =
    view === "day"
      ? formatLongDate(range.start)
      : t("print.week", { range: formatDateRange(range.start, lastDay) })

  return (
    <>
      {printStyles}
      <div className={PRINT_ONLY_CLASS} data-testid="print-schedule">
        <div className="tc-print-root">
          <header className="tc-print-header">
            <h1>{title}</h1>
            <p>{period}</p>
          </header>
          {days.length === 0 ? (
            <p className="tc-print-empty">{t("print.empty")}</p>
          ) : (
            days.map((day) => (
              <section key={day.date.getTime()} className="tc-print-day">
                <h2>
                  {capitalize(format(day.date, "EEEE d MMMM", { locale: fr }))}
                </h2>
                {day.items.map(({ event, start, end }) => (
                  <article
                    key={event.key}
                    className="tc-print-event"
                    data-canceled={event.canceled}
                    style={{ borderInlineStartColor: event.color }}
                  >
                    <div className="tc-print-time">
                      {event.allDay
                        ? t("event.allDay")
                        : formatTimeRange(start, end)}
                    </div>
                    <div className="tc-print-body">
                      <div className="tc-print-title">
                        <span
                          className="tc-print-dot"
                          style={{ backgroundColor: event.color }}
                          aria-hidden
                        />
                        <span className="tc-print-name">{event.title}</span>
                        {event.repeat && (
                          <RepeatSymbol
                            className="tc-print-repeat"
                            label={t("personalEvents.repeat.repeats")}
                          />
                        )}
                        <span className="tc-print-type">
                          {event.canceled
                            ? t("event.canceled")
                            : t(`eventTypes.${event.type}`)}
                        </span>
                      </div>
                      {(event.location ||
                        event.teachers.length > 0 ||
                        showCalendar) && (
                        <div className="tc-print-meta">
                          {event.location && <span>{event.location}</span>}
                          {event.teachers.length > 0 && (
                            <span>{event.teachers.join(", ")}</span>
                          )}
                          {showCalendar && <span>{event.calendarName}</span>}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            ))
          )}
          <footer className="tc-print-footer">{t("print.footer")}</footer>
        </div>
        <style>{PRINT_CSS}</style>
      </div>
    </>
  )
})
