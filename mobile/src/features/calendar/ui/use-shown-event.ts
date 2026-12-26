import { useEffect, useEffectEvent, useState } from "react"

import {
  type EventDate,
  type EventDetails,
  eventKey,
  useEventDetails,
} from "@/features/calendar/data"
import { onMovedDate } from "@/features/personal-events/edits"
import { useDisplayZone } from "@/features/settings/prefs"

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
  /** The student moved the date: what `date` names now is taken as it is. */
  isMoved: boolean
  /** The date is missing for too long. */
  isGone: boolean
}

const dateOf = ({ id, day }: EventDetails): EventDate => ({ uid: id, day })

const placeOf = (event: EventDetails | null, zone: string) =>
  event ? { ...dateOf(event), startsAt: event.startsAt, zone } : undefined

/** The link can still have the name that the date had in its series. */
function isNameOf({ date, event }: Shown, name: EventDate): boolean {
  const key = eventKey(name)
  return (
    (event !== null && eventKey(dateOf(event)) === key) ||
    (date.uid !== undefined &&
      eventKey({ uid: date.uid, day: date.day }) === key)
  )
}

/** An event that shows once is said to be gone at once. */
const canBeAway = ({ event, isMoved }: Shown): boolean =>
  event !== null && (event.series !== undefined || isMoved)

/**
 * The rows of before the student's edit can still be there: under the name of an event that
 * repeats no more, they have a date with a day.
 */
const withoutOld = (event: EventDetails | null, { isMoved, date }: Shown) =>
  isMoved && event?.day !== date.day ? null : event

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
  const zone = useDisplayZone()
  const asked = eventKey({ uid: uid ?? "", day })
  const opened: Shown = {
    asked,
    date: { uid, day },
    event: null,
    text: null,
    isMoved: false,
    isGone: false,
  }
  const [state, setState] = useState(opened)
  const shown = state.asked === asked ? state : opened
  const { date, event: last, isMoved } = shown
  const read = useEventDetails(
    date.uid,
    date.day,
    isMoved ? undefined : placeOf(last, zone),
  )

  const found = withoutOld(read.event, shown)
  const event = found?.kind === "personal" ? found : null
  const text = event && JSON.stringify(event)
  if (event && (text !== shown.text || isMoved || shown.isGone)) {
    setState({ asked, date, event, text, isMoved: false, isGone: false })
  }

  const follow = useEffectEvent((from: EventDate, to: EventDate) => {
    if (isNameOf(shown, from)) setState({ ...shown, date: to, isMoved: true })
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
