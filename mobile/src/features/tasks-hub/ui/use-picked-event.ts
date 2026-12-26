import { useState } from "react"

import {
  type CalendarEvent,
  eventKey,
  toTaskTarget,
} from "@/features/calendar/data"
import { usePersonalEventRow } from "@/features/personal-events/data"

/** An event of the student is found where the write finds it: its date can be another event. */
function useKeyNow(picked: CalendarEvent | undefined, zone: string) {
  const target = picked && toTaskTarget(picked, zone)
  const date = typeof target === "object" ? target : undefined
  const { row } = usePersonalEventRow(date?.uid, date?.day, date)
  const name = date && row ? { uid: row.uid, day: row.day } : picked?.identity
  return name && eventKey(name)
}

/**
 * What has the task. One that left the list stays picked, and no other takes its place:
 * the write says whether it is still there.
 */
export function usePickedEvent(
  events: readonly CalendarEvent[],
  pinnedUid: string | undefined,
  zone: string,
) {
  const [picked, setPicked] = useState<CalendarEvent>()
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!picked && pinned) setPicked(pinned)
  const key = useKeyNow(picked, zone)
  const now = events.find(({ identity }) => eventKey(identity) === key)
  // The next change starts from where it is now.
  const isMoved =
    now !== undefined &&
    picked !== undefined &&
    (eventKey(picked.identity) !== key ||
      now.startsAt.getTime() !== picked.startsAt.getTime())
  if (isMoved) setPicked(now)
  return [now ?? picked, setPicked] as const
}
