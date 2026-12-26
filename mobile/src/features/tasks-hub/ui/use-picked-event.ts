import type { TimetableClass } from "@timecalendar/client-core/classes"
import { useState } from "react"

import {
  type CalendarEvent,
  toDateShown,
  toSchoolClass,
} from "@/features/calendar/data"
import { findPickedClass } from "@/features/event-checklists/data"
import {
  type DateToFollow,
  useFollowedDate,
} from "@/features/personal-events/data"

/** A date of an event of the student, or a class as the list showed it last. */
interface Picked {
  date?: DateToFollow
  schoolClass?: TimetableClass
}

/** The rows of the list, to find the one that is picked. */
function readRows(events: readonly CalendarEvent[], zone: string) {
  const dates: (DateToFollow & { event: CalendarEvent })[] = []
  const classes: (TimetableClass & { event: CalendarEvent })[] = []
  for (const event of events) {
    const date = toDateShown(event, zone)
    if (date) dates.push({ date, event })
    else classes.push({ ...toSchoolClass(event), event })
  }
  return { dates, classes }
}

/**
 * What has the task: a row of the list, or nothing. A date is followed while the list
 * changes, as the details follow theirs: once it is gone, or over, it is not picked any more,
 * also when it comes back later. A class is picked while the list has the one that the
 * student saw. `hasChanged`: the student can pick it again.
 */
export function usePickedEvent(
  events: readonly CalendarEvent[],
  pinnedUid: string | undefined,
  zone: string,
) {
  const [picked, setPicked] = useState<Picked | null>(null)
  const pick = (event: CalendarEvent) => {
    const date = toDateShown(event, zone)
    setPicked(date ? { date: { date } } : { schoolClass: toSchoolClass(event) })
  }
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!picked && pinned) pick(pinned)

  const { dates, classes } = readRows(events, zone)
  const followed = useFollowedDate(picked?.date ?? null, zone, dates)
  const day = followed?.isAway ? undefined : followed?.date
  const last = picked?.schoolClass
  const found = last && findPickedClass(last, classes)
  // Another class can take its id, or its room, at the next refresh.
  if (found && (found.uid !== last.uid || found.location !== last.location))
    pick(found.event)

  const row =
    found ??
    dates.find(({ date }) => date.uid === day?.uid && date.day === day.day)
  return {
    event: row?.event,
    isGone: picked !== null && !row,
    hasChanged: last
      ? !found && classes.some(({ uid }) => uid === last.uid)
      : followed?.gone != null && followed.isStillThere,
    pick,
  }
}
