import type {
  Day,
  EventFormValues,
  EventTime,
  RepeatForm,
  RepeatValues,
} from "@timecalendar/client-core/events"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { shortDate } from "../../business/repeatFormWords"
import { isInvalidDate } from "./eventFormSchema"
import type { RepeatPage } from "./Repeat/RepeatChoiceField"
import type { SheetPage } from "./useSeriesQuestion"

/** Downloaded for who can use them: see `useRepeatOffer`. */
type RepeatScreens = Pick<
  typeof import("./Repeat/screens"),
  "RepeatFields" | "repeatPageOf"
>

/** What the form needs to show how its event repeats. */
export type EventRepeating = {
  screens: RepeatScreens
  /** What the form holds of a repetition, with what the student picked since it opened. */
  read: (
    form: { opened: EventFormValues; saved: EventFormValues },
    picked: RepeatValues,
  ) => RepeatForm
  /** Whether an event without a rule may start to repeat. */
  isOffered: boolean
  /** The day of the last class of the timetable. */
  lastClass: Day | null
}

export type FormRepeatOptions = {
  repeating: EventRepeating | null
  initial: EventFormValues
  time: EventTime
  /** The date is gone, and its series was there without it since. */
  isNewEvent: boolean
  formId: string
  /** The form was saved, and refused. */
  showsErrors: boolean
}

/** What is typed under "Répéter", its lines and its pages. Nothing while it does not show. */
export function useFormRepeat({
  repeating,
  initial,
  time: { startsAt, endsAt },
  isNewEvent,
  formId,
  showsErrors,
}: FormRepeatOptions): {
  form: RepeatForm | null
  /** With every value of the form, to save it. */
  readWith: (saved: EventFormValues) => RepeatForm | null
  fields: ReactNode
  pageFor: (title: string) => SheetPage | null
  /** Moves to the field that keeps the form from being saved. */
  focusError: () => void
} {
  const { i18n } = useTranslation()
  const [picked, setPicked] = useState<RepeatValues>({})
  const [page, setPage] = useState<RepeatPage | null>(null)
  const [isMenuOpen, setMenuOpen] = useState(false)
  const selectRef = useRef<{ focus: () => void }>(null)
  const endRef = useRef<HTMLElement>(null)

  // The line does not go away under the fingers of who types.
  const isOffered = repeating?.isOffered === true
  const [wasOffered, setWasOffered] = useState(isOffered)
  if (isOffered && !wasOffered) setWasOffered(true)

  const [returns, setReturns] = useState(0)
  useEffect(() => {
    if (returns > 0) selectRef.current?.focus()
  }, [returns])
  const openPage = (next: RepeatPage | null) => {
    setPage(next)
    if (next === null) setReturns((count) => count + 1)
  }

  // Added again, the date is a new event: what was picked was about its series. Nothing
  // stays open either, where the line of before would be one more click away.
  const [wasNewEvent, setWasNewEvent] = useState(isNewEvent)
  if (wasNewEvent !== isNewEvent) {
    setWasNewEvent(isNewEvent)
    if (isNewEvent) {
      setPicked({})
      setMenuOpen(false)
      if (page !== null) openPage(null)
    }
  }
  useEffect(() => {
    // The fields of the end went away, maybe with the focus.
    if (isNewEvent && document.activeElement === document.body)
      selectRef.current?.focus()
  }, [isNewEvent])

  const read = repeating?.read
  const readForm = useMemo(() => {
    if (!read) return null
    const saved = { ...initial, startsAt, endsAt }
    const canRepeat =
      wasOffered || read({ opened: initial, saved }, {}).choice !== null
    return canRepeat
      ? (values: RepeatValues, typed = saved) =>
          read({ opened: initial, saved: typed }, values)
      : null
  }, [read, initial, startsAt, endsAt, wasOffered])
  const form = useMemo(() => readForm?.(picked) ?? null, [readForm, picked])

  const shown = repeating && readForm && form && { repeating, readForm, form }
  const start = isInvalidDate(startsAt) ? initial.startsAt : startsAt

  return {
    form,
    readWith: (saved) => readForm?.(picked, saved) ?? null,
    fields: shown && (
      <shown.repeating.screens.RepeatFields
        values={picked}
        onChange={setPicked}
        form={shown.form}
        onOpenPage={openPage}
        isMenuOpen={isMenuOpen}
        onOpenMenu={setMenuOpen}
        lastClass={shown.repeating.lastClass}
        showsErrors={showsErrors}
        selectRef={selectRef}
        endRef={endRef}
      />
    ),
    pageFor: (title) =>
      shown && page
        ? {
            ...shown.repeating.screens.repeatPageOf({
              page,
              onOpenPage: openPage,
              form: shown.form,
              read: (values) => shown.readForm({ ...picked, ...values }),
              onChange: (choice) => setPicked({ ...picked, choice }),
              formId: `${formId}-repeat`,
            }),
            subtitle: [title.trim(), shortDate(start, i18n.language)]
              .filter((part) => part !== "")
              .join(" · "),
          }
        : null,
    focusError: () => {
      if (form?.error === "noDates") selectRef.current?.focus()
      else endRef.current?.querySelector("input")?.focus()
    },
  }
}
