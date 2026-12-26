import { useState } from "react"

import {
  type CalendarEvent,
  eventKey,
  toDateShown,
} from "@/features/calendar/data"
import {
  isSamePlace,
  toDateOnScreen,
  usePersonalEventRow,
  useWhenMissing,
} from "@/features/personal-events/data"

interface Picked {
  event: CalendarEvent
  /** Its date was missing at the last look: only the very same one can come back. */
  isAway: boolean
  /** It was missing for too long: the student picks again. */
  gone: { hasChanged: boolean } | null
}

const placeOf = ({ identity: { uid, day }, series, startsAt }: CalendarEvent) =>
  toDateOnScreen({ uid, day, series, startsAt })

/**
 * What has the task: a row of the list, or nothing. An event of the student is found where
 * the write finds it: its date can be another event. Once it is gone, or over, nothing is
 * picked, also when a class has its id. `hasChanged`: the student can pick it again.
 */
export function usePickedEvent(
  events: readonly CalendarEvent[],
  pinnedUid: string | undefined,
  zone: string,
) {
  const [state, setState] = useState<Picked>()
  const pick = (event: CalendarEvent) =>
    setState({ event, isAway: false, gone: null })
  // For an event that repeats, its next date is the one ticked.
  const pinned = events.find(({ identity }) => identity.uid === pinnedUid)
  if (!state && pinned) pick(pinned)
  const { event: picked, isAway = false, gone = null } = state ?? {}
  const date = picked && toDateShown(picked, zone)
  const { row, isStillThere, ready } = usePersonalEventRow(
    date?.uid,
    date?.day,
    date && { date, isAway },
  )
  const isMissing = date !== undefined && ready && !row && !gone
  if (state && isMissing !== isAway && !gone)
    setState({ ...state, isAway: isMissing })
  useWhenMissing(isMissing ? eventKey(date) : null, () =>
    setState(
      (current) =>
        current && { ...current, gone: { hasChanged: isStillThere } },
    ),
  )
  if (!picked || isMissing || gone)
    return {
      event: undefined,
      isGone: picked !== undefined,
      hasChanged: gone?.hasChanged === true,
      pick,
    }

  const key = eventKey(
    date && row ? { uid: row.uid, day: row.day } : picked.identity,
  )
  const now = events.find(
    ({ identity }) =>
      identity.source === picked.identity.source && eventKey(identity) === key,
  )
  // The next change starts from where it is now.
  if (now && !isSamePlace(placeOf(now), placeOf(picked))) pick(now)
  return { event: now, isGone: !now, hasChanged: false, pick }
}
