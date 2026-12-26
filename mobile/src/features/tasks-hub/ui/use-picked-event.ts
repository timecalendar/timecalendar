import { useState } from "react"

import {
  type CalendarEvent,
  eventKey,
  toDateShown,
} from "@/features/calendar/data"
import {
  type DateToFollow,
  toDateOnScreen,
  useFollowedDate,
} from "@/features/personal-events/data"

/** A row of the list, to follow. */
function toFollow(event: CalendarEvent, zone: string): DateToFollow {
  const date = toDateShown(event, zone)
  if (date) return { date }
  const { identity, startsAt } = event
  return {
    date: toDateOnScreen({ uid: identity.uid, day: undefined, startsAt }),
    isClass: true,
  }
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
  const [start, setStart] = useState<DateToFollow | null>(null)
  const pick = (event: CalendarEvent) => setStart(toFollow(event, zone))
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!start && pinned) pick(pinned)

  const list = events.map((event) => toFollow(event, zone))
  const followed = useFollowedDate(start, zone, list)
  const place = followed?.isAway ? undefined : followed
  const event = events.find(
    ({ identity }) =>
      place &&
      (identity.source !== "personal") === (place.isClass === true) &&
      eventKey(identity) ===
        eventKey({ uid: place.date.uid, day: place.date.day }),
  )
  return {
    event,
    isGone: start !== null && !event,
    hasChanged: followed?.gone != null && followed.isStillThere,
    pick,
  }
}
