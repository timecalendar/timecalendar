import {
  intlClock,
  type MarkedDate,
  markedDate,
} from "@timecalendar/client-core/events"
import { useMemo } from "react"
import { isInSeries, toDatedEvent } from "@/modules/calendar/business/repeats"
import {
  useWorkspaceStore,
  type WorkspaceStore,
} from "@/modules/calendar/store/calendarStore"
import type { DateMarkRow } from "@/modules/calendar/store/workspaceRows"

// What the mark of a date says to a student: a mark only has the name of its date.

/** With an event of its own, the student changed the date. Without, they removed it. */
export const markLabel = ({ isReplaced }: { isReplaced: boolean }) =>
  isReplaced ? "changedDate" : "removedDate"

export const readMark = (
  events: WorkspaceStore["personalEvents"],
  { date }: Pick<DateMarkRow, "date">,
): MarkedDate<ReturnType<typeof toDatedEvent>> =>
  markedDate(
    { events: events.filter(isInSeries).map(toDatedEvent), marks: [] },
    date,
    intlClock,
  )

/** The records of the marks whose date is an event of its own. */
export function useReplacedDates(): ReadonlySet<string> {
  const events = useWorkspaceStore((state) => state.personalEvents)
  const marks = useWorkspaceStore((state) => state.dateMarks)
  return useMemo(
    () =>
      new Set(
        marks
          .filter((mark) => readMark(events, mark).isReplaced)
          .map(({ id }) => id),
      ),
    [events, marks],
  )
}
