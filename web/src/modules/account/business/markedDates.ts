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

type Marked = MarkedDate<ReturnType<typeof toDatedEvent>>

/** Reads the marks of these events. */
export function markReader(
  events: WorkspaceStore["personalEvents"],
): (mark: Pick<DateMarkRow, "date">) => Marked {
  const content = {
    events: events.filter(isInSeries).map(toDatedEvent),
    marks: [],
  }
  return ({ date }) => markedDate(content, date, intlClock)
}

/** By the record of a mark. */
export type MarkedDates = ReadonlyMap<
  string,
  Pick<Marked, "date" | "isReplaced">
>

export function useMarkedDates(): MarkedDates {
  const events = useWorkspaceStore((state) => state.personalEvents)
  const marks = useWorkspaceStore((state) => state.dateMarks)
  return useMemo(() => {
    const read = markReader(events)
    return new Map(marks.map((mark) => [mark.id, read(mark)]))
  }, [events, marks])
}
