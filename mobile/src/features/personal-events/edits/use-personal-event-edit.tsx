import {
  type AskedQuestion,
  pickIn,
  type SeriesAnswer,
  type SeriesDeed,
  type SeriesEdit,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AccessibilityInfo,
  ActionSheetIOS,
  Alert,
  Platform,
} from "react-native"

import { resolveLocale } from "@/features/calendar/data"
import {
  type DateOnScreen,
  type DateToFollow,
  type LastShown,
  ofSeenDate,
  studentClock,
  tellMoved,
  toSeenDate,
  useFollowedDate,
} from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { recordUnknownError } from "@/firebase"
import {
  type ScreenQuestion,
  useScreenQuestion,
} from "@/hooks/use-screen-question"

import { deedOf, type EditOutcome, runEdit } from "./run-edit"
import type { Reader, ShownQuestion } from "./scope-words"
import { SeriesQuestionDialog } from "./series-question-dialog"
import { showQuestion } from "./series-question-ios"

/**
 * How long a question takes no answer: a press that comes sooner was for the page or the
 * question before. A second press on what asks counts as the first one for as long, and so
 * does one on a form that the question just gave back.
 */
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
   * delete a personal event, whether it repeats or not. "cancelled" when the student said
   * no, and when the question ended with its screen.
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

/** The usual confirmation: this event shows once. It says how many tasks go with it. */
function confirmDeletion(
  tasks: number,
  { t }: Reader,
  onAnswer: (answer: true | null) => void,
) {
  Alert.alert(
    t("personalEvents.form.deleteConfirmation.title"),
    [
      t("personalEvents.form.deleteConfirmation.message"),
      ...(tasks > 0 ? [t("personalEvents.scope.tasks", { count: tasks })] : []),
    ].join("\n"),
    [
      {
        text: t("personalEvents.form.deleteConfirmation.cancel"),
        style: "cancel",
        onPress: () => onAnswer(null),
      },
      {
        text: t("personalEvents.form.deleteConfirmation.confirm"),
        style: "destructive",
        onPress: () => onAnswer(true),
      },
    ],
    Platform.OS === "android"
      ? { cancelable: true, onDismiss: () => onAnswer(null) }
      : undefined,
  )
}

/** A question of the system closes with any press, so it is asked again after one too soon. */
function askSystem<T>(
  ask: (onAnswer: (answer: T | null) => void) => void,
  isOpen: () => boolean,
  onAnswer: (answer: T | null) => void,
) {
  const askedAt = Date.now()
  ask((answer) => {
    const isTooSoon = Date.now() - askedAt < NEW_FOR_MS
    if (answer !== null && isTooSoon && isOpen())
      return askSystem(ask, isOpen, onAnswer)
    onAnswer(answer)
  })
}

interface EditOptions {
  /** The event of the screen is missing, and nothing can be done with it. */
  isAway?: boolean | undefined
  /**
   * The date of the screen, which follows it. Null for a class. A list has many and gives
   * none: the date of the question is then followed here.
   */
  shown?: LastShown | null | undefined
}

/** The question stays on its day, and that date can be in another event since. */
function latestOn(
  shown: LastShown | null,
  request: SeriesRequest,
  zone: string,
): SeriesRequest | null {
  if (!shown) return request
  if (shown.isAway) return null
  const seen = toSeenDate(shown.date)
  return studentClock(zone).isSameDay(seen.shownAt, request.shownAt)
    ? { ...request, ...seen }
    : request
}

export function usePersonalEventEdit({
  isAway,
  shown: shownNow,
}: EditOptions = {}): PersonalEventEdit {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const reader: Reader = { t, locale: resolveLocale(i18n.language), zone }
  const [pending, setPending] = useState<Pending | null>(null)
  const [failure, setFailure] = useState<PersonalEventEditFailure | null>(null)
  const beginQuestion = useScreenQuestion({ isAway })
  const isOfList = shownNow === undefined
  const [asking, setAsking] = useState<DateToFollow | null>(null)
  const ofQuestion = useFollowedDate(isOfList ? asking : null, zone)
  const latest = isOfList ? ofQuestion : shownNow
  const latestShown = useRef<LastShown | null>(latest)
  useEffect(() => {
    latestShown.current = latest
  })
  const running = useRef<{ isAsking: boolean }>(null)
  const lastQuestion = useRef<{ question: ScreenQuestion; at: number }>(null)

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
    isOpen: () => boolean,
  ): Promise<SeriesAnswer | null> =>
    new Promise((resolve) => {
      if (Platform.OS === "ios")
        return askSystem<SeriesAnswer>(
          (onAnswer) => showQuestion(shown, reader, onAnswer),
          isOpen,
          resolve,
        )
      const { hasChanged, asked } = shown
      setPending({
        shown,
        answer: pickIn(asked.question, picked ?? undefined),
        isNew: true,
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
    const last = lastQuestion.current
    const isSecondPress = last !== null && Date.now() - last.at < NEW_FOR_MS
    if (last?.question.isOpen() && isSecondPress) return "cancelled"
    // Before its question, and while it writes, the edit before goes to its end. A question
    // does not hold the next one: an alert of iPhone can close without a word.
    if (running.current?.isAsking === false) return "cancelled"
    const run = { isAsking: false }
    running.current = run
    let onEnd = () => {}
    const ended = new Promise<null>((resolve) => {
      onEnd = () => resolve(null)
    })
    let hasSheet = false
    const question = beginQuestion(() => {
      onEnd()
      setPending(null)
      setAsking(null)
      if (hasSheet) ActionSheetIOS.dismissActionSheet()
    })
    if (isOfList) {
      latestShown.current = null
      setAsking({ date })
    }
    /** The answer, or null once the question ended: nothing is written then. */
    const answerTo = async <T,>(ask: () => Promise<T>): Promise<T | null> => {
      lastQuestion.current = { question, at: Date.now() }
      run.isAsking = true
      const answer = await Promise.race([ask(), ended])
      run.isAsking = false
      return question.isOpen() ? answer : null
    }
    const request = { ...toSeenDate(date), edit }
    const deed = deedOf(request)
    let outcome: EditOutcome | "failed" = "failed"
    try {
      outcome = await runEdit(request, zone, {
        confirmDeletion: async (tasks) =>
          (await answerTo(
            () =>
              new Promise<true | null>((resolve) =>
                askSystem<true>(
                  (onAnswer) => confirmDeletion(tasks, reader, onAnswer),
                  question.isOpen,
                  resolve,
                ),
              ),
          )) === true,
        askWhich: (asked: AskedQuestion, picked) =>
          answerTo(async () => {
            hasSheet = Platform.OS === "ios" && asked.question.ask === "choose"
            const shown = { asked, deed, title, hasChanged: picked !== null }
            const answer = await askWhich(shown, picked, question.isOpen)
            hasSheet = false
            return answer
          }),
        onWrite,
        latestOf: (one) => latestOn(latestShown.current, one, zone),
        onMoved: (shown, from) =>
          tellMoved(ofSeenDate(from), ofSeenDate(shown)),
      })
    } catch (error) {
      recordUnknownError(error, FAILED[deed])
    }
    if (running.current === run) running.current = null
    if (!question.isOpen() && outcome === "cancelled") return outcome
    question.close()
    // Until here it stays on screen: a question asked again takes its place.
    setPending(null)
    setAsking(null)
    if (outcome === "saved") setFailure(null)
    else if (outcome !== "cancelled") setFailure({ deed, reason: outcome })
    return outcome
  }

  const question = pending ? (
    <SeriesQuestionDialog
      shown={pending.shown}
      answer={pending.answer}
      reader={reader}
      // Not the first one: it would be read as a button that nobody can use.
      isClosed={pending.isNew && pending.shown.hasChanged}
      // Only the answer, and of this question: the wait can end at the same moment, and so
      // can the question.
      onPick={(answer) =>
        setPending((current) =>
          current?.shown === pending.shown ? { ...current, answer } : current,
        )
      }
      onAnswer={(answer) => {
        if (answer === null || !pending.isNew) pending.onAnswer(answer)
      }}
    />
  ) : null

  return { start, question, failure }
}
