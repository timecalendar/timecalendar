import GlobalStyles from "@mui/material/GlobalStyles"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { useMemo } from "react"
import {
  eventsByDay,
  formatDateRange,
  formatLongDate,
  formatTimeRange,
  viewRange,
} from "../helpers/dateHelpers"
import { EVENT_TYPE_LABELS } from "../helpers/eventStyle"
import type { CalendarViewMode, WorkspaceEvent } from "../types"

// The printed timetable: a plain black-on-white list of the active week (or
// day), whatever the screen's colour scheme. It is always in the DOM, hidden on
// screen; `@media print` swaps it with the interactive page, so the browser's
// own print command (Ctrl+P) gets it too, not only the "Imprimer" button.

/** Put on the interactive page: hidden on paper. */
export const SCREEN_ONLY_CLASS = "tc-screen-only"
const PRINT_ONLY_CLASS = "tc-print-only"

const printStyles = (
  <GlobalStyles
    styles={{
      "@media screen": {
        [`.${PRINT_ONLY_CLASS}`]: { display: "none !important" },
      },
      "@media print": {
        // Zero page margin suppresses browser URL headers/footers (important
        // on `/c/<token>` so bearer tokens are never printed onto paper).
        "@page": { margin: 0 },
        ".tc-print-root": { padding: "12mm" },
        ":root, html, body": {
          colorScheme: "light",
          background: "#fff !important",
          color: "#000 !important",
          height: "auto !important",
          overflow: "visible !important",
        },
        // The app chrome and everything floating over it.
        [`.${SCREEN_ONLY_CLASS}, .MuiModal-root, .MuiPopover-root, .MuiPopper-root, .MuiTooltip-popper, [data-sonner-toaster]`]:
          { display: "none !important" },
        [`.${PRINT_ONLY_CLASS}`]: { display: "block !important" },
      },
    }}
  />
)

export type PrintScheduleViewProps = {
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

export function PrintScheduleView({
  title,
  events,
  view,
  anchorDate,
  showCalendar = false,
}: PrintScheduleViewProps) {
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
      : `Semaine du ${formatDateRange(range.start, lastDay)}`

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
            <p className="tc-print-empty">Aucun cours sur cette période.</p>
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
                      {event.allDay ? "Journée" : formatTimeRange(start, end)}
                    </div>
                    <div className="tc-print-body">
                      <div className="tc-print-title">
                        <span
                          className="tc-print-dot"
                          style={{ backgroundColor: event.color }}
                          aria-hidden
                        />
                        <span className="tc-print-name">{event.title}</span>
                        <span className="tc-print-type">
                          {event.canceled
                            ? "Annulé"
                            : EVENT_TYPE_LABELS[event.type]}
                        </span>
                      </div>
                      {(event.location ||
                        event.teachers.length > 0 ||
                        showCalendar) && (
                        <div className="tc-print-meta">
                          {[
                            event.location,
                            event.teachers.join(", "),
                            showCalendar ? event.calendarName : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            ))
          )}
          <footer className="tc-print-footer">TimeCalendar</footer>
        </div>
        <style>{PRINT_CSS}</style>
      </div>
    </>
  )
}

// Fixed ink colours: the printout never follows the dark scheme.
const PRINT_CSS = `
.tc-print-root { color: #000; background: #fff; font-size: 10.5pt; line-height: 1.35; }
.tc-print-header { border-bottom: 2px solid #000; padding-bottom: 6pt; margin-bottom: 10pt; }
.tc-print-header h1 { font-size: 16pt; font-weight: 800; margin: 0; }
.tc-print-header p { margin: 2pt 0 0; font-size: 10.5pt; color: #333; }
.tc-print-day { margin-top: 10pt; }
.tc-print-day h2 { font-size: 11.5pt; font-weight: 750; margin: 0 0 4pt; padding-bottom: 2pt; border-bottom: 1px solid #999; break-after: avoid; page-break-after: avoid; }
.tc-print-event { display: grid; grid-template-columns: 26mm 1fr; gap: 3mm; padding: 4pt 6pt; margin-bottom: 4pt; border: 1px solid #bbb; border-inline-start: 4pt solid #000; border-radius: 3pt; break-inside: avoid; page-break-inside: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tc-print-time { font-weight: 700; font-variant-numeric: tabular-nums; }
.tc-print-title { display: flex; align-items: baseline; gap: 5pt; font-weight: 700; }
.tc-print-name { flex: 1; min-width: 0; }
.tc-print-event[data-canceled="true"] .tc-print-name { text-decoration: line-through; }
.tc-print-dot { flex-shrink: 0; width: 7pt; height: 7pt; border-radius: 50%; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tc-print-type { flex-shrink: 0; font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #333; }
.tc-print-meta { margin-top: 1pt; color: #333; }
.tc-print-empty { color: #333; }
.tc-print-footer { margin-top: 14pt; font-size: 8.5pt; color: #555; }
`
