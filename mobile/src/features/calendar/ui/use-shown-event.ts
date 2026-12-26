import { useEffect, useEffectEvent, useState } from "react"

import {
  type EventDate,
  type EventDetails,
  eventKey,
  useEventDetails,
} from "@/features/calendar/data"
import { onMovedDate } from "@/features/personal-events/edits"

/**
 * How long a date of a series can be missing before its details close. An edit from another
 * device can hide the date just before the event that takes its place is there.
 */
export const GONE_AFTER_MS = 500

interface Followed {
  /** The key of the date that the screen was opened for. */
  asked: string
  date: EventDate
}

interface LastShown {
  asked: string
  text: string
  event: EventDetails
}

const dateOf = ({ id, day }: EventDetails): EventDate => ({ uid: id, day })

/**
 * The event of the details. A date of a series is followed where the student moves it, and
 * stays on screen for a moment when it is missing: nothing can be done with it then.
 */
export function useShownEvent(uid: string | undefined, day?: string) {
  const asked = eventKey({ uid: uid ?? "", day })
  const [followed, setFollowed] = useState<Followed | null>(null)
  const date = followed?.asked === asked ? followed.date : { uid, day }
  const read = useEventDetails(date.uid, date.day)
  const { event } = read

  const follow = useEffectEvent((from: EventDate, to: EventDate) => {
    const key = eventKey(from)
    // The link can still have the name that the date had in its series.
    const names = [
      ...(date.uid === undefined ? [] : [{ uid: date.uid, day: date.day }]),
      ...(event ? [dateOf(event)] : []),
    ]
    if (names.some((name) => eventKey(name) === key))
      setFollowed({ asked, date: to })
  })
  useEffect(() => onMovedDate((from, to) => follow(from, to)), [])

  const [last, setLast] = useState<LastShown | null>(null)
  const text = event?.series ? JSON.stringify(event) : null
  if (event?.series && text !== null) {
    if (last?.text !== text || last.asked !== asked)
      setLast({ asked, text, event })
  } else if (event && last) setLast(null)

  const isAway = event === null && last?.asked === asked
  useEffect(() => {
    if (!isAway) return
    const timer = setTimeout(() => setLast(null), GONE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [isAway])

  return isAway
    ? { ...read, event: last.event, loading: false, isAway }
    : { ...read, isAway }
}
