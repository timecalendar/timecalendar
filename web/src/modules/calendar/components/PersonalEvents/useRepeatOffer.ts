import { useMemo } from "react"
import type { TimetableEvents } from "../../business/eventDates"
import { lastCourseDay } from "../../business/nextCourse"
import { isInSeries } from "../../business/repeats"
import { useDownload } from "../../data/queries/download"
import { useIsRepeatOffered } from "../../data/queries/repeat"
import { useWorkspaceStore } from "../../store/calendarStore"
import { REPEAT_SCREENS_MODULE } from "./repeatPreload"
import type { EventRepeating } from "./useFormRepeat"

export type RepeatOffer = Omit<EventRepeating, "read">

/**
 * What the form of this timetable shows of a repetition. Asked before the form opens, which
 * waits for none of it. Null while the switch is closed and nothing repeats, or until the
 * screens are there.
 */
export function useRepeatOffer(events: TimetableEvents): RepeatOffer | null {
  const isOffered = useIsRepeatOffered()
  // An event that repeats can be changed and stopped, whatever the switch says.
  const hasSeries = useWorkspaceStore((state) =>
    state.personalEvents.some(isInSeries),
  )
  const screens = useDownload({
    ...REPEAT_SCREENS_MODULE,
    isNeeded: isOffered || hasSeries,
  })
  const lastClass = useMemo(() => lastCourseDay(events), [events])
  return useMemo(
    () => screens && { screens, isOffered, lastClass },
    [screens, isOffered, lastClass],
  )
}
