import {
  asksForEndDay,
  type Day,
  type EventFormValues,
  type EventTime,
  offeredLastClass,
  type RepeatForm,
  type RepeatValues,
} from "@timecalendar/client-core/events"
import { useMemo, useState } from "react"
import { Platform } from "react-native"

import { useIsRepeatOffered } from "@/features/account/data"
import { readLastClassDay } from "@/features/calendar/data"
import {
  type DateOfForm,
  isOnlyThisDate,
  readRepeatOf,
} from "@/features/personal-events/data"

/** A list that the form opens itself. */
export type RepeatList = "choice" | "end"

export interface FormRepeat {
  /** What the student picked since the form opened. */
  picked: RepeatValues
  onPick: (picked: RepeatValues) => void
  /** What it gives. */
  form: RepeatForm
  /** What another pick would give. */
  read: (picked: RepeatValues) => RepeatForm
  /** On iPhone, the day of the last class while it is offered. Android has it in its dialog. */
  lastClass: Day | null
  zone: string
  openList: RepeatList | null
  onOpenList: (list: RepeatList | null) => void
  /** Another one closes the menu of an iPhone and the page "Personnaliser". */
  openKey: string
}

interface TypedTime {
  shown: DateOfForm | null
  opened: EventFormValues
  time: EventTime
  zone: string
}

/**
 * Reads the repetition for the hours of the form. Each read goes through every event that
 * an edit can reach, so it waits for new hours, a pick or an arrival: a letter of the title
 * runs none. The memos are written out, since a build without the compiler needs them too.
 */
function useReader({ shown, opened, time, zone }: TypedTime) {
  const { startsAt, endsAt } = time
  const isNew = shown === null
  const { inRows = null, isNewEvent = false, isDeleted = false } = shown ?? {}
  return useMemo(() => {
    const date = isNew ? null : { inRows, isNewEvent, isDeleted }
    const typed = { opened, saved: { ...opened, startsAt, endsAt } }
    return (picked: RepeatValues) => readRepeatOf(date, typed, picked, zone)
  }, [isNew, inRows, isNewEvent, isDeleted, opened, startsAt, endsAt, zone])
}

/**
 * The day of the last class, when one press can end the event with it. It is read each time
 * the student asks for an end by date, and then kept: a letter of the title reads no class.
 */
export function useOfferedLastClass(
  picked: RepeatValues,
  form: RepeatForm | null,
  zone: string,
): Day | null {
  const isAsked = form !== null && asksForEndDay(picked, form)
  const lastClass = useMemo(
    () => (isAsked ? readLastClassDay(zone) : null),
    [isAsked, zone],
  )
  return form && offeredLastClass(picked, form, lastClass)
}

/** Whether the form says that its changes are for this date alone. */
export function useIsOnlyThisDate(
  { shown, opened, time, zone }: TypedTime,
  edit: RepeatForm["edit"],
): boolean {
  const { startsAt, endsAt } = time
  const { inRows = null, isNewEvent = false, isAway = false } = shown ?? {}
  return useMemo(
    () =>
      isOnlyThisDate(
        { inRows, isNewEvent, isAway },
        opened,
        { startsAt, endsAt },
        edit,
        zone,
      ),
    [inRows, isNewEvent, isAway, opened, startsAt, endsAt, edit, zone],
  )
}

/**
 * What is picked under "Répéter". Null when the event does not repeat and this version, or
 * the server, does not offer it: a series can always be changed and stopped.
 */
export function useFormRepeat(typed: TypedTime): FormRepeat | null {
  const [picked, setPicked] = useState<RepeatValues>({})
  const [openList, setOpenList] = useState<RepeatList | null>(null)

  // The line does not go away under the finger of the student.
  const isOffered = useIsRepeatOffered()
  const [wasOffered, setWasOffered] = useState(isOffered)
  if (isOffered && !wasOffered) setWasOffered(true)

  // Added again, the date is a new event: what was picked was about its series. Nothing
  // stays open either, where the choices of before would be one touch away.
  const isNewEvent = typed.shown?.isNewEvent === true
  const [wasNewEvent, setWasNewEvent] = useState(isNewEvent)
  if (isNewEvent && !wasNewEvent) {
    setWasNewEvent(true)
    setPicked({})
    setOpenList(null)
  }

  const read = useReader(typed)
  const canRepeat = useMemo(
    () => wasOffered || read({}).choice !== null,
    [wasOffered, read],
  )
  const form = useMemo(
    () => (canRepeat ? read(picked) : null),
    [canRepeat, read, picked],
  )
  // What is picked does not wait out of sight for the switch to open again.
  if (!canRepeat && Object.keys(picked).length > 0) setPicked({})
  // A line that goes away would come back with its dialog open.
  const hasLine = form && (openList === "choice" || form.choice)
  if (openList && !hasLine) setOpenList(null)
  const { zone } = typed
  const lastClass = useOfferedLastClass(
    picked,
    Platform.OS === "ios" ? form : null,
    zone,
  )
  const openKey = isNewEvent ? "new" : "own"
  // The same object while nothing of it changes: the page "Personnaliser" gets it.
  return useMemo(
    () =>
      form && {
        picked,
        onPick: setPicked,
        form,
        read,
        lastClass,
        zone,
        openList,
        onOpenList: setOpenList,
        openKey,
      },
    [picked, form, read, lastClass, zone, openList, openKey],
  )
}
