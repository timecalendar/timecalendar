import { copyClass, findClass } from "@timecalendar/client-core/classes"
import { useState } from "react"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  type CalendarEvent,
  eventKey,
  toDateShown,
  toSchoolClass,
} from "@/features/calendar/data"
import { indexStudentClasses } from "@/features/event-checklists/data"
import {
  type DateToFollow,
  toDateOnScreen,
  useFollowedDate,
} from "@/features/personal-events/data"

const isClass = ({ identity }: CalendarEvent) => identity.source !== "personal"

/** A class to follow, under the id that it had when the student picked it. */
const followClass = (uid: string, { startsAt }: CalendarEvent) => ({
  date: toDateOnScreen({ uid, day: undefined, startsAt }),
  isClass: true,
})

/** The classes of the list, to find one again as a saved task does. */
const useClassesOf = (events: readonly CalendarEvent[]) =>
  indexStudentClasses(
    events.flatMap((event) =>
      isClass(event) ? [{ ...toSchoolClass(event), event }] : [],
    ),
    useUserCalendarsSnapshot().calendars,
  )

/** What the student picked, as the list showed it then. */
interface Picked {
  start: DateToFollow
  /** For a class: a refresh can give its id to another one. */
  savedClass: ReturnType<typeof copyClass>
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
  const classes = useClassesOf(events)
  const [picked, setPicked] = useState<Picked | null>(null)
  const pick = (event: CalendarEvent) => {
    const date = toDateShown(event, zone)
    setPicked(
      date
        ? { start: { date }, savedClass: null }
        : {
            start: followClass(event.id, event),
            savedClass: copyClass(toSchoolClass(event), classes),
          },
    )
  }
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!picked && pinned) pick(pinned)

  const start = picked?.start ?? null
  const classNow = findClass(picked?.savedClass, classes)?.events[0].event
  const list: DateToFollow[] = events.flatMap((event) => {
    const date = toDateShown(event, zone)
    return date ? [{ date }] : []
  })
  if (start && classNow) list.push(followClass(start.date.uid, classNow))
  const followed = useFollowedDate(start, zone, list)

  const rowOf = ({ date, isClass: isOfSchool }: DateToFollow) =>
    isOfSchool
      ? classNow
      : events.find(
          (event) =>
            !isClass(event) &&
            eventKey(event.identity) ===
              eventKey({ uid: date.uid, day: date.day }),
        )
  const event = followed && !followed.isAway ? rowOf(followed) : undefined
  // Another class can stand under the id of the one that is gone.
  const isStillThere = start?.isClass
    ? classNow !== undefined ||
      events.some((one) => isClass(one) && one.id === start.date.uid)
    : followed?.isStillThere === true
  return {
    event,
    isGone: picked !== null && !event,
    hasChanged: followed?.gone != null && isStillThere,
    pick,
  }
}
