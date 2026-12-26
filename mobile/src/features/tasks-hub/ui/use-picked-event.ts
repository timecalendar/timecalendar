import {
  copyClass,
  findClass,
  type SavedClass,
  type Timetable,
} from "@timecalendar/client-core/classes"
import { useState } from "react"

import {
  type CalendarEvent,
  toDateShown,
  toSchoolClass,
} from "@/features/calendar/data"
import { type TaskTarget, useTimetable } from "@/features/event-checklists/data"
import {
  type DateToFollow,
  toDateOnScreen,
  useFollowedDate,
} from "@/features/personal-events/data"

interface Picked {
  start: DateToFollow
  /**
   * For a class, its copy as the list showed it: a refresh can give its id to another one.
   * The sheet and the write both find it with this one.
   */
  savedClass: SavedClass | null
}

/** A class to follow, under the id that it had when the student picked it. */
const followClass = (uid: string, { startsAt }: CalendarEvent) => ({
  date: toDateOnScreen({ uid, day: undefined, startsAt }),
  isClass: true,
})

/**
 * The events of the student in the list, and the class that is picked. That one is found
 * among all the classes: another one can look like the only one in the list.
 */
function rowsToFollow(
  events: readonly CalendarEvent[],
  picked: Picked | null,
  index: Timetable | undefined,
  zone: string,
): (DateToFollow & { event: CalendarEvent })[] {
  const found = index && findClass(picked?.savedClass, index)?.events[0]
  return events.flatMap((event) => {
    const date = toDateShown(event, zone)
    if (date) return [{ date, event }]
    return picked && event.id === found?.uid.trim()
      ? [{ ...followClass(picked.start.date.uid, event), event }]
      : []
  })
}

/**
 * What has the task: a row of the list, or nothing. It is followed while the list changes,
 * as the details follow their date. Once it is gone, or over, nothing is picked, also when a
 * class has its id or when it comes back later. `hasChanged`: the student can pick it again.
 */
export function usePickedEvent(
  events: readonly CalendarEvent[],
  pinnedUid: string | undefined,
  zone: string,
) {
  const index = useTimetable()?.index
  const [picked, setPicked] = useState<Picked | null>(null)
  const pick = (event: CalendarEvent) => {
    const date = toDateShown(event, zone)
    if (date) setPicked({ start: { date }, savedClass: null })
    else if (index)
      setPicked({
        start: followClass(event.id, event),
        savedClass: copyClass(toSchoolClass(event), index),
      })
  }
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!picked && pinned && index) pick(pinned)

  const rows = rowsToFollow(events, picked, index, zone)
  const followed = useFollowedDate(picked?.start ?? null, zone, rows)
  const now = followed?.isAway ? undefined : followed
  const event = rows.find(
    ({ date, isClass }) =>
      isClass === now?.isClass &&
      date.uid === now?.date.uid &&
      date.day === now.date.day,
  )?.event
  const target: TaskTarget | undefined =
    event && (picked?.savedClass ?? toDateShown(event, zone))
  // For a class: another one can stand under its id.
  const isStillThere =
    followed?.isStillThere ||
    (followed?.isClass && events.some(({ id }) => id === followed.date.uid))
  return {
    event,
    target,
    isGone: picked !== null && !event,
    hasChanged: followed?.gone != null && isStillThere === true,
    pick,
  }
}
