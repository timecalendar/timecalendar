import { useEffect, useState } from "react"

import {
  type EventDetails,
  eventKey,
  personalRowToEventDetails,
  useEventDetails,
} from "@/features/calendar/data"
import {
  type DateToFollow,
  type FollowedDate,
  toDateOnScreen,
  useFollowedDate,
} from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { checkAccount } from "@/features/sync/data/pull"

/** What the student looks at. */
interface Shown {
  /** The key of the date that the screen was opened for. */
  asked: string
  /** The date of the student that the link gave, from the first read on. */
  start: DateToFollow | null
  /** That event as it was last on screen. */
  event: EventDetails | null
  /** The same as a text, to know when it changed. */
  text: string | null
}

/** What the student looks at after a read: the same object when nothing changed. */
function afterRead(shown: Shown, event: EventDetails | null): Shown {
  if (event?.kind !== "personal") return shown
  const text = JSON.stringify(event)
  if (text === shown.text) return shown
  const { id: uid, day, series, startsAt } = event
  const start = shown.start ?? {
    date: toDateOnScreen({ uid, day, series, startsAt }),
  }
  return { ...shown, start, event, text }
}

/** An event that shows once and that is deleted: the screen says so at once. */
const isDeleted = (event: EventDetails | null, followed: FollowedDate) =>
  followed.isAway &&
  !event?.series &&
  !followed.isMoved &&
  !(followed.gone?.wasChanged ?? followed.isStillThere)

/**
 * The event of the details, which stay on the date that they show. They follow it, and no
 * other date ever takes its place, nor a class with the same id. A date that is missing
 * stays on screen for a moment: nothing can be done with it then, and `isGone` says that
 * the details have to close. An event that shows once and that is deleted is said to be
 * gone at once.
 */
export function useShownEvent(uid: string | undefined, day?: string) {
  const asked = eventKey({ uid: uid ?? "", day })
  const zone = useDisplayZone()
  const opened: Shown = { asked, start: null, event: null, text: null }
  const [state, setState] = useState(opened)
  const shown = state.asked === asked ? state : opened
  const read = useEventDetails(uid, day)
  const followed = useFollowedDate(shown.start, zone)
  const row = followed?.row
  const now = afterRead(
    shown,
    shown.start ? (row ? personalRowToEventDetails(row) : null) : read.event,
  )
  if (now !== state) setState(now)

  // Another device can have changed it since. Nobody waits for the answer. What arrives
  // leaves the start as it is: the same opening does not ask again.
  const isOpen = now.start !== null
  useEffect(() => {
    if (isOpen) checkAccount()
  }, [asked, isOpen])

  const base = {
    /** Where the screen is, for a question that is open over it. */
    shown: null,
    isAway: false,
    isGone: false,
    isDeleted: false,
    hasChanged: false,
  }
  if (!now.start) return { ...read, ...base }
  const event = { event: now.event, loading: false, subjectOccurrenceCount: 1 }
  if (!followed) return { ...base, ...event }
  if (isDeleted(now.event, followed))
    return { ...base, ...event, event: null, isDeleted: true }
  const { isAway, gone } = followed
  return {
    ...event,
    shown: followed,
    isAway,
    isGone: gone !== null,
    isDeleted: false,
    hasChanged: gone?.wasChanged === true,
  }
}
