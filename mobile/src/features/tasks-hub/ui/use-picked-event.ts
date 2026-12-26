import { useState } from "react"

import {
  type CalendarEvent,
  eventKey,
  toDateShown,
} from "@/features/calendar/data"
import { usePersonalEventRow } from "@/features/personal-events/data"

/**
 * What has the task. An event of the student is found where the write finds it: its date
 * can be another event. Once it is gone nothing is picked, also when a class has its id. A
 * class that left the list stays picked, and the write says whether it is still there.
 */
export function usePickedEvent(
  events: readonly CalendarEvent[],
  pinnedUid: string | undefined,
  zone: string,
) {
  const [picked, pick] = useState<CalendarEvent>()
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!picked && pinned) pick(pinned)
  const date = picked && toDateShown(picked, zone)
  const { row, ready } = usePersonalEventRow(date?.uid, date?.day, date)
  const isGone = date !== undefined && ready && !row
  if (!picked || isGone) return { event: undefined, isGone, pick }

  const key = eventKey(
    date && row ? { uid: row.uid, day: row.day } : picked.identity,
  )
  const now = events.find(
    ({ identity }) =>
      identity.source === picked.identity.source && eventKey(identity) === key,
  )
  // The next change starts from where it is now.
  const isMoved =
    now !== undefined &&
    (eventKey(picked.identity) !== key ||
      now.startsAt.getTime() !== picked.startsAt.getTime())
  if (isMoved) pick(now)
  return { event: now ?? picked, isGone, pick }
}
