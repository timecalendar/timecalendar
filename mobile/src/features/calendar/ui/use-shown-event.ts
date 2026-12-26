import { isSameSeen } from "@timecalendar/client-core/events"
import { useEffect, useEffectEvent, useState } from "react"

import {
  type EventDetails,
  eventKey,
  useEventDetails,
} from "@/features/calendar/data"
import {
  type DateOnScreen,
  toDateOnScreen,
  toSeenDate,
} from "@/features/personal-events/data"
import { onMovedDate } from "@/features/personal-events/edits"

/**
 * How long a date of a series can be missing before its details close. An edit from another
 * device can hide the date just before the event that takes its place is there.
 */
export const GONE_AFTER_MS = 500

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
  /** The date is missing for too long. */
  isGone: boolean
}

/** Where the date is: every later read finds that one again, or nothing. */
function placeOf({ event, next }: Shown): DateOnScreen | undefined {
  if (next || !event) return next ?? undefined
  const { id: uid, day, series, startsAt } = event
  return toDateOnScreen({ uid, day, series, startsAt })
}

/** The link can still have the name that the date had in its series. */
function isOnDate(shown: Shown, date: DateOnScreen): boolean {
  const { uid, day } = shown.date
  const place = placeOf(shown)
  return (
    (place !== undefined && isSameSeen(toSeenDate(place), toSeenDate(date))) ||
    (uid !== undefined && eventKey({ uid, day }) === eventKey(date))
  )
}

/** An event that shows once is said to be gone at once. */
const canBeAway = ({ event, next }: Shown): boolean =>
  event !== null && (event.series !== undefined || next !== null)

/**
 * The rows of before the student's edit can still be there: under the name of an event that
 * repeats no more, they have a date with a day.
 */
const withoutOld = (event: EventDetails | null, { next }: Shown) =>
  next && event?.day !== next.day ? null : event

/** Tells when this date is missing for too long. */
function useWhenMissing(date: string | null, onGone: () => void) {
  const gone = useEffectEvent(onGone)
  useEffect(() => {
    if (date === null) return
    const timer = setTimeout(() => gone(), GONE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [date])
}

/**
 * The event of the details, which stay on the date that they show. When it is moved they
 * follow it, and no other date ever takes its place. A date of a series that is missing
 * stays on screen for a moment: nothing can be done with it then, and `isGone` says that
 * the details have to close.
 */
export function useShownEvent(uid: string | undefined, day?: string) {
  const asked = eventKey({ uid: uid ?? "", day })
  const opened: Shown = {
    asked,
    date: { uid, day },
    event: null,
    text: null,
    next: null,
    isGone: false,
  }
  const [state, setState] = useState(opened)
  const shown = state.asked === asked ? state : opened
  const { date, event: last, next } = shown
  const read = useEventDetails(date.uid, date.day, placeOf(shown))

  const found = withoutOld(read.event, shown)
  const event = found?.kind === "personal" ? found : null
  const text = event && JSON.stringify(event)
  if (event && (text !== shown.text || next || shown.isGone)) {
    setState({ asked, date, event, text, next: null, isGone: false })
  }

  const follow = useEffectEvent((from: DateOnScreen, to: DateOnScreen) => {
    if (isOnDate(shown, from)) setState({ ...shown, date: to, next: to })
  })
  useEffect(() => onMovedDate((from, to) => follow(from, to)), [])

  const isAway = found === null && canBeAway(shown)
  useWhenMissing(isAway && !read.loading ? asked : null, () =>
    setState((current) =>
      current.asked === asked ? { ...current, isGone: true } : current,
    ),
  )

  return {
    ...read,
    ...(isAway && { event: last, loading: false }),
    isAway,
    isGone: isAway && shown.isGone,
  }
}
