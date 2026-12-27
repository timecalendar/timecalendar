import { intlClock, markReader } from "@timecalendar/client-core/events"
import type { TFunction } from "i18next"
import { useMemo } from "react"
import { isInSeries, toDatedEvent } from "@/modules/calendar/business/repeats"
import {
  useWorkspaceStore,
  type WorkspaceStore,
} from "@/modules/calendar/store/calendarStore"
import { dayOfYearOf } from "./moments"

// What the mark of a date says to a student: a mark only has the name of its date.

/** With an event of its own, the student changed the date. Without, they removed it. */
export const markLabel = ({ isReplaced }: { isReplaced: boolean }) =>
  isReplaced ? "changedDate" : "removedDate"

/** "date" when what happened to it is said beside. */
export type DateLabel = ReturnType<typeof markLabel> | "date"

/** "Date supprimée : jeu. 5 nov. 2026", without a day when nothing here gives it. */
export const dateText = (
  { label, day }: { label: DateLabel; day: Date | null },
  t: TFunction<"account">,
  language: string,
) =>
  day
    ? t(`compare.${label}On`, { day: dayOfYearOf(day, language) })
    : t(`compare.fields.${label}`)

/** Reads the marks of these events. */
export const openMarks = (events: WorkspaceStore["personalEvents"]) =>
  markReader(
    { events: events.filter(isInSeries).map(toDatedEvent), marks: [] },
    intlClock,
  )

type Marked = ReturnType<ReturnType<typeof openMarks>>

/** By the record of a mark. */
export type MarkedDates = ReadonlyMap<
  string,
  Marked & {
    /** False once the date is back in its series. */
    isHidden: boolean
  }
>

export function useMarkedDates(): MarkedDates {
  const events = useWorkspaceStore((state) => state.personalEvents)
  const marks = useWorkspaceStore((state) => state.dateMarks)
  return useMemo(() => {
    const read = openMarks(events)
    return new Map(
      marks.map(({ id, date, hidden }) => [
        id,
        { ...read(date), isHidden: hidden },
      ]),
    )
  }, [events, marks])
}
