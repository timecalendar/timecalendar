import type {
  EventFormValues,
  EventTime,
  RepeatForm,
  RepeatValues,
} from "@timecalendar/client-core/events"
import { useState } from "react"

import { useIsRepeatOffered } from "@/features/account/data"
import { type DateOfForm, readRepeatOf } from "@/features/personal-events/data"

export interface FormRepeat {
  /** What the student picked since the form opened. */
  picked: RepeatValues
  onPick: (picked: RepeatValues) => void
  /** What it gives. */
  form: RepeatForm
  /** The list of the choices is open, where the form opens it itself. */
  isListOpen: boolean
  onOpenList: (isOpen: boolean) => void
  /** Another one closes what the system has open, such as the menu of an iPhone. */
  openKey: string
}

/**
 * What is picked under "Répéter". Null when the event does not repeat and this version, or
 * the server, does not offer it: a series can always be changed and stopped.
 */
export function useFormRepeat({
  shown,
  opened,
  time: { startsAt, endsAt },
  zone,
}: {
  shown: DateOfForm | null
  opened: EventFormValues
  time: EventTime
  zone: string
}): FormRepeat | null {
  const [picked, setPicked] = useState<RepeatValues>({})
  const [isListOpen, setListOpen] = useState(false)

  // The line does not go away under the finger of the student.
  const isOffered = useIsRepeatOffered()
  const [wasOffered, setWasOffered] = useState(isOffered)
  if (isOffered && !wasOffered) setWasOffered(true)

  // Added again, the date is a new event: what was picked was about its series. Nothing
  // stays open either, where the choices of before would be one touch away.
  const isNewEvent = shown?.isNewEvent === true
  const [wasNewEvent, setWasNewEvent] = useState(isNewEvent)
  if (isNewEvent && !wasNewEvent) {
    setWasNewEvent(true)
    setPicked({})
    setListOpen(false)
  }

  const typed = { opened, saved: { ...opened, startsAt, endsAt } }
  const canRepeat =
    wasOffered || readRepeatOf(shown, typed, {}, zone).choice !== null
  if (!canRepeat) return null
  return {
    picked,
    onPick: setPicked,
    form: readRepeatOf(shown, typed, picked, zone),
    isListOpen,
    onOpenList: setListOpen,
    openKey: isNewEvent ? "new" : "own",
  }
}
