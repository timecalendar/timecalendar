import {
  type AskedQuestion,
  pickIn,
  type SeriesAnswer,
  type SeriesDeed,
  type SeriesEdit,
} from "@timecalendar/client-core/events"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo, Alert, Platform } from "react-native"

import { resolveLocale } from "@/features/calendar/data"
import { type DateOnScreen, toOpenDate } from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { recordUnknownError } from "@/firebase"

import { tellMoved } from "./moved-dates"
import { deedOf, type EditOutcome, runEdit } from "./run-edit"
import type { Reader, ShownQuestion } from "./scope-words"
import { SeriesQuestionDialog } from "./series-question-dialog"
import { showQuestionSheet } from "./series-question-sheet"

/** How long a question that was asked again takes no answer. */
export const NEW_FOR_MS = 500

export interface PersonalEventEditRequest {
  /** The date where the student is, as the screen shows it. */
  date: DateOnScreen
  /** What the event is called in the question. */
  title: string
  edit: SeriesEdit
  /** The student answered, and the edit is written now. */
  onWrite?: (() => void) | undefined
}

export interface PersonalEventEditFailure {
  deed: SeriesDeed
  /** "changed": the event is not the one of the screen any more. */
  reason: "failed" | "changed"
}

interface PersonalEventEdit {
  /**
   * Asks which dates, when there is a choice, then writes them. The only way to change or
   * delete a personal event, whether it repeats or not.
   */
  start: (request: PersonalEventEditRequest) => Promise<EditOutcome | "failed">
  /** Where the question of Android shows. */
  question: ReactNode
  /** Why the last edit was not written. */
  failure: PersonalEventEditFailure | null
}

type Answer = (answer: SeriesAnswer | null) => void

/** The question of Android. The one of iPhone belongs to the system. */
interface Pending {
  shown: ShownQuestion
  answer: SeriesAnswer
  isNew: boolean
  onAnswer: Answer
}

const FAILED = {
  change: "Failed to save personal event",
  remove: "Failed to delete personal event",
} as const

/** The usual confirmation: this event shows once. */
function confirmDeletion({ t }: Reader, onAnswer: (answer: boolean) => void) {
  Alert.alert(
    t("personalEvents.form.deleteConfirmation.title"),
    t("personalEvents.form.deleteConfirmation.message"),
    [
      {
        text: t("personalEvents.form.deleteConfirmation.cancel"),
        style: "cancel",
        onPress: () => onAnswer(false),
      },
      {
        text: t("personalEvents.form.deleteConfirmation.confirm"),
        style: "destructive",
        onPress: () => onAnswer(true),
      },
    ],
    Platform.OS === "android"
      ? { cancelable: true, onDismiss: () => onAnswer(false) }
      : undefined,
  )
}

/** A question that was asked again: an answer that comes too soon was for the one before. */
function askOnSheet(shown: ShownQuestion, reader: Reader, onAnswer: Answer) {
  const askedAt = Date.now()
  showQuestionSheet(shown, reader, (answer) => {
    const isTooSoon = shown.hasChanged && Date.now() - askedAt < NEW_FOR_MS
    if (answer && isTooSoon) return askOnSheet(shown, reader, onAnswer)
    onAnswer(answer)
  })
}

export function usePersonalEventEdit(): PersonalEventEdit {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const reader: Reader = { t, locale: resolveLocale(i18n.language), zone }
  const [pending, setPending] = useState<Pending | null>(null)
  const [failure, setFailure] = useState<PersonalEventEditFailure | null>(null)
  const isAsking = useRef(false)

  const isNew = pending?.isNew === true
  useEffect(() => {
    if (!isNew) return
    const timer = setTimeout(
      () => setPending((current) => current && { ...current, isNew: false }),
      NEW_FOR_MS,
    )
    return () => clearTimeout(timer)
  }, [isNew, pending?.shown])

  const askWhich = (
    shown: ShownQuestion,
    picked: SeriesAnswer | null,
  ): Promise<SeriesAnswer | null> =>
    new Promise((resolve) => {
      if (Platform.OS === "ios") return askOnSheet(shown, reader, resolve)
      const { hasChanged, asked } = shown
      setPending({
        shown,
        answer: pickIn(asked.question, picked ?? undefined),
        isNew: hasChanged,
        onAnswer: resolve,
      })
      if (hasChanged)
        AccessibilityInfo.announceForAccessibility(
          t("personalEvents.scope.changedMeanwhile"),
        )
    })

  const start = async ({
    date,
    title,
    edit,
    onWrite,
  }: PersonalEventEditRequest): Promise<EditOutcome | "failed"> => {
    if (isAsking.current) return "cancelled"
    isAsking.current = true
    // An alert of iPhone can close without a word (the escape gesture of VoiceOver): the
    // next press asks again.
    if (Platform.OS === "ios")
      queueMicrotask(() => {
        isAsking.current = false
      })
    const request = { open: toOpenDate(date), shownAt: date.startsAt, edit }
    const deed = deedOf(request)
    let outcome: EditOutcome | "failed" = "failed"
    try {
      outcome = await runEdit(request, zone, {
        confirmDeletion: () =>
          new Promise((resolve) => confirmDeletion(reader, resolve)),
        askWhich: (asked: AskedQuestion, picked) =>
          askWhich({ asked, deed, title, hasChanged: picked !== null }, picked),
        onWrite,
        onMoved: ({ event, day }) =>
          tellMoved(date, { uid: event, day: day ?? undefined }),
      })
    } catch (error) {
      recordUnknownError(error, FAILED[deed])
    }
    isAsking.current = false
    // Until here it stays on screen: a question asked again takes its place.
    setPending(null)
    if (outcome === "saved") setFailure(null)
    else if (outcome !== "cancelled") setFailure({ deed, reason: outcome })
    return outcome
  }

  const question = pending ? (
    <SeriesQuestionDialog
      shown={pending.shown}
      answer={pending.answer}
      reader={reader}
      isClosed={pending.isNew}
      onPick={(answer) => setPending({ ...pending, answer })}
      onAnswer={pending.onAnswer}
    />
  ) : null

  return { start, question, failure }
}
