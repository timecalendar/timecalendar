import { isSameSeen } from "@timecalendar/client-core/events"
import { useEffect, useEffectEvent, useState } from "react"

import {
  type EventDetails,
  type UseEventDetails,
  eventKey,
  useEventDetails,
} from "@/features/calendar/data"
import {
  type DateOnScreen,
  type LastShown,
  studentClock,
  toDateOnScreen,
  toSeenDate,
  useWhenMissing,
} from "@/features/personal-events/data"
import { onMovedDate } from "@/features/personal-events/edits"
import { useDisplayZone } from "@/features/settings/prefs"

/** What the student looks at. */
interface Shown {
  /** The key of the date that the screen was opened for. */
  asked: string
  /** The name of the link, or the one that the student's edit gave to the date. */
  date: { uid: string | undefined; day?: string | undefined }
  /** The event of the student that is on screen. */
  event: EventDetails | null
  /** That event as a text, to know when it changed. */
  text: string | null
  /** The date as the student's own edit left it, until the rows have it. */
  next: DateOnScreen | null
  /** It was missing at the last look: only the very same date can come back. */
  isAway: boolean
  /**
   * The date was missing for too long, and never comes back here. `hasChanged`: something of
   * it still shows, and the student can open it again.
   */
  gone: { hasChanged: boolean } | null
}

/** Where the date is: every later read finds that one again, or nothing. */
function lastOf({ event, next, isAway }: Shown): LastShown | undefined {
  // The rows of before the student's edit can still be there.
  if (next) return { date: next, isAway: true }
  if (!event) return undefined
  const { id: uid, day, series, startsAt } = event
  return { date: toDateOnScreen({ uid, day, series, startsAt }), isAway }
}

/** The link can still have the name that the date had in its series. */
function isOnDate(shown: Shown, date: DateOnScreen, zone: string): boolean {
  const { uid, day } = shown.date
  const last = lastOf(shown)
  if (!last)
    return uid !== undefined && eventKey({ uid, day }) === eventKey(date)
  return isSameSeen(toSeenDate(last.date), toSeenDate(date), studentClock(zone))
}

/** What the read says of the date on screen. A read that is on its way says nothing. */
function seeRead(shown: Shown, read: UseEventDetails) {
  const found = shown.gone ? null : read.event
  const isUnseen = found === null && shown.event !== null
  return {
    event: found?.kind === "personal" ? found : null,
    isUnseen,
    isMissing: isUnseen && !read.loading,
  }
}
type Seen = ReturnType<typeof seeRead>

/** What the student looks at after that read: the same object when nothing changed. */
function afterRead(shown: Shown, { event, isMissing }: Seen): Shown {
  if (!event)
    return isMissing && !shown.isAway ? { ...shown, isAway: true } : shown
  const text = JSON.stringify(event)
  if (text === shown.text && !shown.next && !shown.isAway) return shown
  return { ...shown, event, text, next: null, isAway: false }
}

/** An event that shows once and that is deleted. */
const isDeleted = ({ event, next }: Shown, hasChanged: boolean) =>
  !event?.series && !next && !hasChanged

/**
 * The event of the details, which stay on the date that they show. They follow it, and no
 * other date ever takes its place. A date that is missing stays on screen for a moment:
 * nothing can be done with it then, and `isGone` says that the details have to close. An
 * event that shows once and that is deleted is said to be gone at once.
 */
export function useShownEvent(uid: string | undefined, day?: string) {
  const asked = eventKey({ uid: uid ?? "", day })
  const zone = useDisplayZone()
  const opened: Shown = {
    asked,
    date: { uid, day },
    event: null,
    text: null,
    next: null,
    isAway: false,
    gone: null,
  }
  const [state, setState] = useState(opened)
  const shown = state.asked === asked ? state : opened
  const { date, gone } = shown
  const last = lastOf(shown)
  const read = useEventDetails(date.uid, date.day, last && { ...last, zone })
  const seen = seeRead(shown, read)
  const now = afterRead(shown, seen)
  if (now !== shown) setState(now)

  const follow = useEffectEvent((from: DateOnScreen, to: DateOnScreen) => {
    if (isOnDate(shown, from, zone))
      setState({ ...shown, date: to, next: to, gone: null })
  })
  useEffect(() => onMovedDate((from, to) => follow(from, to)), [])

  const { isMissing } = seen
  const hasChanged = gone?.hasChanged ?? read.isStillThere === true
  useWhenMissing(isMissing ? asked : null, () =>
    setState((current) =>
      current.asked === asked ? { ...current, gone: { hasChanged } } : current,
    ),
  )

  if (isMissing && isDeleted(shown, hasChanged))
    return {
      ...read,
      event: null,
      loading: false,
      shown: null,
      isAway: false,
      isGone: false,
      hasChanged,
    }
  const isOnScreen = seen.event !== null || seen.isUnseen
  return {
    ...read,
    ...(seen.isUnseen && { event: shown.event, loading: false }),
    /** Where the screen is, for a question that is open over it. */
    shown: isOnScreen ? (last ?? null) : null,
    isAway: isMissing,
    isGone: isMissing && gone !== null,
    hasChanged,
  }
}
