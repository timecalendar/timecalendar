import { isSameSeen } from "@timecalendar/client-core/events"
import { useEffect, useEffectEvent, useState } from "react"

import {
  type EventDetails,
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
  const { date, event: last, next, gone } = shown
  const read = useEventDetails(date.uid, date.day, lastOf(shown))

  const found = gone ? null : read.event
  const event = found?.kind === "personal" ? found : null
  const text = event && JSON.stringify(event)
  const isUnseen = found === null && last !== null
  // The read of the event that took its place says nothing yet.
  const isMissing = isUnseen && !read.loading
  if (event && (text !== shown.text || next || shown.isAway))
    setState({ ...shown, event, text, next: null, isAway: false })
  else if (isMissing && !shown.isAway) setState({ ...shown, isAway: true })

  const follow = useEffectEvent((from: DateOnScreen, to: DateOnScreen) => {
    if (isOnDate(shown, from, zone))
      setState({ ...shown, date: to, next: to, gone: null })
  })
  useEffect(() => onMovedDate((from, to) => follow(from, to)), [])

  const hasChanged = gone?.hasChanged ?? read.isStillThere === true
  useWhenMissing(isMissing ? asked : null, () =>
    setState((current) =>
      current.asked === asked ? { ...current, gone: { hasChanged } } : current,
    ),
  )

  // An event that shows once, which is deleted.
  const isDeleted = isMissing && !last.series && !next && !hasChanged
  const isAway = isMissing && !isDeleted
  return {
    ...read,
    ...(isUnseen && { event: isDeleted ? null : last, loading: false }),
    /** Where the screen is, for a question that is open over it. */
    shown: event || (isUnseen && !isDeleted) ? (lastOf(shown) ?? null) : null,
    isAway,
    isGone: isAway && gone !== null,
    hasChanged,
  }
}
