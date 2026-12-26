import {
  type EventFormValues,
  type HeldFields,
  knownOf,
  onDayOf,
  textsOnForm,
  textsToShow,
  textsTypedOver,
  TIME_FIELDS,
  type TypedTexts,
  withFieldsHeld,
  withFieldsLeft,
  withTextTyped,
} from "@timecalendar/client-core/events"
import { useLayoutEffect, useMemo, useState } from "react"
import type { UseFormReturn } from "react-hook-form"
import { browserClock } from "../../business/dateHelpers"

type Fields = readonly (keyof EventFormValues)[]

/**
 * What an open form knows of its event. Another device can change it: a text that nobody
 * typed is then the new one, by the rules of `client-core`, and a field where the student is
 * waits until they leave it. The start and the end wait together, and their day does not
 * while an hour is typed.
 */
export function useFormEvent(
  now: EventFormValues,
  { getValues, setValue }: UseFormReturn<EventFormValues>,
  isSubmitted: boolean,
) {
  const [typed, setTyped] = useState<TypedTexts>({})
  const [held, setHeld] = useState<HeldFields>({})
  const [isInHour, setIsInHour] = useState(false)
  const known = useMemo(() => {
    const all = knownOf(now, held)
    return isInHour ? onDayOf(all, now.startsAt, browserClock) : all
  }, [now, held, isInHour])

  const texts = textsOnForm(typed, known)
  useLayoutEffect(() => {
    for (const field of textsToShow(texts, getValues()))
      setValue(field, texts[field], { shouldValidate: isSubmitted })
  })

  const { title, color, location, description } = textsTypedOver(typed, known)
  const typedOver = useMemo(
    () => ({ title, color, location, description }),
    [title, color, location, description],
  )

  const enter = (fields: Fields) =>
    setHeld((before) => withFieldsHeld(before, fields, now))

  return {
    known,
    /** What the form shows. Its fields get it once this is drawn. */
    texts,
    /** What the event has, or had where the student typed: the same while they type. */
    typedOver,
    enter,
    enterTime: (isHour: boolean) => {
      enter(TIME_FIELDS)
      setIsInHour(isHour)
    },
    leave: (fields: Fields) =>
      setHeld((before) => withFieldsLeft(before, fields)),
    /** Something covers the form: a browser does not say that its field lost the focus. */
    leaveAll: () => {
      if (Object.keys(held).length > 0) setHeld({})
    },
    type: (field: keyof TypedTexts, text: string) =>
      setTyped((before) => withTextTyped(before, field, text, known)),
  }
}

export type FormEvent = ReturnType<typeof useFormEvent>
