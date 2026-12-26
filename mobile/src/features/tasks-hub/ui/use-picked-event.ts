import { useState } from "react"

import {
  type CalendarEvent,
  eventKey,
  toDateShown,
} from "@/features/calendar/data"
import {
  type DateToFollow,
  useFollowedDate,
  useWhenMissing,
} from "@/features/personal-events/data"

interface Picked {
  event: CalendarEvent
  /** Its date, followed while other devices write. A class has none. */
  start: DateToFollow | null
  /** It was away for too long: the student picks again. */
  isLost: boolean
}

/**
 * What has the task: a row of the list, or nothing. An event of the student is found where
 * the write finds it: its date can be another event. Once it is gone, or over, nothing is
 * picked, also when a class has its id or when it comes back later. `hasChanged`: the
 * student can pick it again.
 */
export function usePickedEvent(
  events: readonly CalendarEvent[],
  pinnedUid: string | undefined,
  zone: string,
) {
  const [state, setState] = useState<Picked>()
  const pick = (event: CalendarEvent) => {
    const date = toDateShown(event, zone)
    setState({ event, start: date ? { date } : null, isLost: false })
  }
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!state && pinned) pick(pinned)

  const followed = useFollowedDate(state?.start ?? null, zone)
  const place = state?.start
    ? followed?.isAway
      ? undefined
      : (followed?.row ?? followed?.date)
    : state?.event.identity
  const key = place && eventKey({ uid: place.uid, day: place.day })
  const now = events.find(
    ({ identity }) =>
      identity.source === state?.event.identity.source &&
      eventKey(identity) === key,
  )
  const isWaiting = state !== undefined && !now && !state.isLost
  useWhenMissing(isWaiting ? state : null, () =>
    setState((current) =>
      current === state && current ? { ...current, isLost: true } : current,
    ),
  )

  const event = state?.isLost ? undefined : now
  return {
    event,
    isGone: state !== undefined && !event,
    hasChanged:
      state?.isLost === true &&
      followed?.isAway === true &&
      followed.isStillThere,
    pick,
  }
}
