import { type Dispatch, type SetStateAction, useState } from "react"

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

/** The date that was picked, followed while other devices write. A class has none. */
function useFollowedDate(
  state: Picked | undefined,
  setState: Dispatch<SetStateAction<Picked | undefined>>,
  zone: string,
) {
  const date = state && toDateShown(state.event, zone)
  const { row, isStillThere, ready } = usePersonalEventRow(
    date?.uid,
    date?.day,
    date && { date, isAway: state?.isAway === true, zone },
  )
  const isMissing = date !== undefined && ready && !row && !state?.gone
  if (state && isMissing !== state.isAway && !state.gone)
    setState({ ...state, isAway: isMissing })
  useWhenMissing(isMissing ? eventKey(date) : null, () =>
    setState(
      (current) =>
        current && { ...current, gone: { hasChanged: isStillThere } },
    ),
  )
  return { row: date && row, isMissing }
}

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
  const { row, isMissing } = useFollowedDate(state, setState, zone)
  if (!state || isMissing || state.gone)
    return {
      event: undefined,
      isGone: state !== undefined,
      hasChanged: state?.gone?.hasChanged === true,
      pick,
    }

  const { event: picked } = state
  const key = eventKey(row ? { uid: row.uid, day: row.day } : picked.identity)
  const now = events.find(
    ({ identity }) =>
      identity.source === picked.identity.source && eventKey(identity) === key,
  )
  // The next change starts from where it is now.
  if (now && !isSamePlace(placeOf(now), placeOf(picked))) pick(now)
  return { event: now, isGone: !now, hasChanged: false, pick }
}
