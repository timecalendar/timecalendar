import {
  type DateMove,
  type EventFormValues,
  findAgain,
  findShown,
  hasSeriesOf,
  isOfSeries,
  onDayOf,
  type OpenDate,
  openOf,
  questionOfSeriesEdit,
  readRepeatForm,
  type RepeatForm,
  type RepeatValues,
  type SeenDate,
  seenOf,
  type SeriesContent,
  stateOfSeen,
} from "@timecalendar/client-core/events"
import { useCallback, useEffect, useMemo, useState } from "react"
import { browserClock } from "../../business/dateHelpers"
import { movedBy } from "../../business/personalEvents"
import { GONE_AFTER_MS } from "../../business/useEventSelection"
import type { PersonalEventFormState } from "../../business/usePersonalEventForm"
import { useWorkspaceStore } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"

export type EventForm = { opened: EventFormValues; saved: EventFormValues }

/** The edit of the form, with the rule that it gives when that one is touched. */
export const changeOf = (form: EventForm, repeat: RepeatForm["edit"]) => ({
  do: "change" as const,
  form: { ...form, zone: browserClock.zone },
  ...(repeat !== undefined && { repeat }),
})

/** A date, with all that says how it repeats. */
type Stored = { content: SeriesContent; open: OpenDate }

/**
 * What the form keeps of its date from one state of the store to the next. Once the date is
 * lost, this form never saves on an event that exists: only the student opens it again.
 */
type Kept = {
  /** Null for an event that is being added. */
  seen: SeenDate | null
  /** Where the store had it last. */
  last: Stored | null
  /** It was missing at the last look: only the very same date can come back. */
  isAway: boolean
  /** It was missing for longer than an edit takes to reach the screen. For good. */
  isLost: boolean
  /**
   * Its series was there without it, at once or later: the form is the one of a new event.
   * Also when the rest of the series goes away.
   */
  isNewEvent: boolean
  /** How many of the `moves` of the store it heard. */
  heard: number
}

/** The form, with what the other edits of this page said since: a task, or an undo. */
function afterMoves(kept: Kept, moves: readonly DateMove[]): Kept {
  if (kept.heard === moves.length) return kept
  const now = { ...kept, heard: moves.length }
  if (!kept.seen || kept.isLost) return now
  const seen = movedBy(kept.seen, moves.slice(kept.heard))
  if (seen === kept.seen) return now
  // The date is only there: another one can be at its first place since.
  return seen ? { ...now, seen, isAway: true } : { ...now, isLost: true }
}

export type EventState =
  /** Being added. */
  | "new"
  | "found"
  /** Missing since a moment. */
  | "away"
  /** Something of it still shows: added again, there would be two of them. */
  | "changed"
  /** Nothing is left of it. */
  | "gone"

/** What the form is about, as the store has it now. The form never closes by itself. */
export function useStoredEvent({
  seen: opened,
  initial,
}: PersonalEventFormState) {
  const personalEvents = useWorkspaceStore((store) => store.personalEvents)
  const dateMarks = useWorkspaceStore((store) => store.dateMarks)
  const tasks = useWorkspaceStore((store) => store.tasks)
  const moves = useWorkspaceStore((store) => store.moves)
  const content = useMemo(
    () => seriesContentOf({ personalEvents, dateMarks, tasks }),
    [personalEvents, dateMarks, tasks],
  )
  const [stored, setKept] = useState<Kept>(() => ({
    seen: opened,
    last: null,
    isAway: false,
    isLost: false,
    isNewEvent: false,
    heard: moves.length,
  }))
  const kept = useMemo(() => afterMoves(stored, moves), [stored, moves])
  const { seen, last, isAway, isLost, isNewEvent, heard } = kept

  const found = useMemo(() => {
    if (!seen || isLost) return null
    const find = isAway ? findAgain : findShown
    return find(content, seen, browserClock)
  }, [content, seen, isAway, isLost])
  const state = useMemo((): EventState => {
    if (!seen) return "new"
    if (found) return "found"
    if (!isLost) return "away"
    // Asked again after each change: a date that is back is not the one of this form.
    const { is } = stateOfSeen(content, seen, browserClock)
    return is === "gone" ? "gone" : "changed"
  }, [content, seen, found, isLost])
  /** The date is gone, and its series is still there now. */
  const hasOtherDates = useMemo(
    () => state === "gone" && seen !== null && hasSeriesOf(content, seen),
    [state, content, seen],
  )

  if (found && (isAway || last?.content !== content))
    setKept({
      ...kept,
      seen: seenOf(found),
      last: { content, open: openOf(found) },
      isAway: false,
    })
  else if (seen && !found && !isAway) setKept({ ...kept, isAway: true })
  else if (hasOtherDates && !isNewEvent) setKept({ ...kept, isNewEvent: true })
  else if (kept !== stored) setKept(kept)

  const isMissing = state === "away"
  useEffect(() => {
    if (!isMissing) return
    const awaySince = Date.now()
    const lose = () => setKept((current) => ({ ...current, isLost: true }))
    const timer = setTimeout(lose, GONE_AFTER_MS)
    return () => {
      clearTimeout(timer)
      // A tab in the background, or a computer at rest, holds the timer: the date can be
      // back before it runs, and was gone all the same.
      if (Date.now() - awaySince >= GONE_AFTER_MS) lose()
    }
  }, [isMissing])

  /** What the form still shows of its date. */
  const shown = useMemo(
    () => (state === "gone" || isNewEvent ? null : last),
    [state, isNewEvent, last],
  )
  /** Its other dates, or those that it has since the form opened. */
  const isDated = seen !== null && isOfSeries(seen)
  const day = isDated ? seen.shownAt.getTime() : null
  /** What the form opened with, on this day. Moved twice, an hour can become another one. */
  const openedOn = useCallback(
    (moment: Date) =>
      isDated ? onDayOf(initial, moment, browserClock) : initial,
    [initial, isDated],
  )
  const now = useMemo(
    () => (day === null ? initial : openedOn(new Date(day))),
    [initial, day, openedOn],
  )
  return useMemo(() => {
    const read = (
      { content, open }: { content: SeriesContent; open: OpenDate | null },
      form: EventForm,
      repeat: RepeatValues,
    ) =>
      readRepeatForm({
        content,
        open,
        form,
        repeat,
        zone: browserClock.zone,
        clock: browserClock.clock,
      })
    return {
      state,
      seen,
      /** Also with an edit of this page that was written since the press of a button. */
      readSeen: () =>
        seen && movedBy(seen, useWorkspaceStore.getState().moves.slice(heard)),
      /** What the form opened with, on the day where its date is now. */
      initial: now,
      openedOn,
      isOfSeries: isDated,
      hasOtherDates,
      isNewEvent,
      /** Whether the other dates of its series stay as they are. */
      isOnlyThisDate: (form: EventForm, repeat: RepeatForm["edit"]) => {
        if (state === "changed" || !shown || !isDated) return false
        const question = questionOfSeriesEdit({
          ...shown,
          edit: changeOf(form, repeat),
          clock: browserClock.clock,
        })
        return question?.ask === "nothing" && question.sentence !== null
      },
      readRepeat: (form: EventForm, repeat: RepeatValues): RepeatForm => {
        if (shown) return read(shown, form, repeat)
        const fresh = { content, open: null }
        // Saved, a date that is gone comes back alone, with what was picked since.
        if (!last || isNewEvent) return read(fresh, form, repeat)
        // An event that is gone is a new one, with all that the form shows of it.
        const { choice, end, isChanged } = read(last, form, repeat)
        return { ...read(fresh, form, { choice, end }), isChanged }
      },
    }
  }, [
    content,
    shown,
    last,
    state,
    seen,
    isDated,
    hasOtherDates,
    isNewEvent,
    heard,
    now,
    openedOn,
  ])
}
