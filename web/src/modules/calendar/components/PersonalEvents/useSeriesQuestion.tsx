import {
  type AskedQuestion,
  pickIn,
  scopeOf,
  type SeriesAnswer,
  type SeriesDeed,
  type SeenDate,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { browserClock } from "../../business/dateHelpers"
import { doneMessage, questionTitle } from "../../business/scopeWords"
import { workspaceActions } from "../../store/calendarStore"
import { SeriesAnswersUI } from "./SeriesAnswersUI"
import { SeriesQuestionUI } from "./SeriesQuestionUI"
import { NEW_FOR_MS } from "./useSaveGuard"

/** A page over the one of a sheet, which stays under it as it was. */
export type SheetPage = {
  title: ReactNode
  subtitle?: string
  children: ReactNode
  actions: ReactNode
  onBack: () => void
}

/** What stays on a date that is edited here: its details, and what is typed there. */
export type SeriesFollower = {
  /** Null once it is deleted. */
  follow: (next: SeenDate | null, from: SeenDate) => void
  /** After the undo of that edit. */
  goBack: (from: SeenDate, to: SeenDate) => void
}

export type SeriesQuestionOptions = {
  deed: SeriesDeed
  /** What the event is called on the page under the question. */
  title: string
  /** The question goes away with this opening of the sheet. */
  session: number
  /** The date as the sheet under the question shows it now. */
  seen: SeenDate | null
  /**
   * The date is not there now, or was lost: a question from before writes nothing. The
   * write alone would take the date that came back in its place.
   */
  isOver: boolean
  selection: SeriesFollower
  onSaved: (message: string, undo: () => Promise<unknown>) => void
}

type Pending = {
  request: SeriesRequest
  asked: AskedQuestion
  answer: SeriesAnswer
  session: number
  /** How many times it was asked: other numbers are a new question. */
  times: number
  /** Asked a moment ago: a second press was for the page or the question before. */
  isNew: boolean
}

/**
 * Changes or deletes dates of a series: asks which ones, when there is a choice, then
 * writes them. The question is asked again when the dates changed while it was open.
 */
export function useSeriesQuestion({
  deed,
  title,
  session,
  seen,
  isOver,
  selection,
  onSaved,
}: SeriesQuestionOptions): {
  /**
   * Resolves once the question shows, or once all is written. True when it was written
   * without a question.
   */
  start: (request: SeriesRequest) => Promise<boolean>
  page: SheetPage | null
  /** The button that asks, which gets the focus back. */
  openerRef: RefObject<HTMLButtonElement | null>
} {
  const { t } = useTranslation("calendar")
  const titleId = useId()
  const openerRef = useRef<HTMLButtonElement>(null)
  const isWriting = useRef(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [backs, setBacks] = useState(0)
  useEffect(() => {
    if (backs > 0) openerRef.current?.focus()
  }, [backs])

  const isNew = pending?.isNew === true
  const times = pending?.times
  useEffect(() => {
    if (!isNew) return
    const timer = setTimeout(
      () => setPending((current) => current && { ...current, isNew: false }),
      NEW_FOR_MS,
    )
    return () => clearTimeout(timer)
  }, [isNew, times])

  const goBack = () => {
    setPending(null)
    setBacks((count) => count + 1)
  }

  /** The question stays on its day, and the date can have another event since. */
  const latestOf = (request: SeriesRequest): SeriesRequest =>
    seen && browserClock.isSameDay(seen.shownAt, request.shownAt)
      ? { ...request, ...seen }
      : request

  /** Never without a word: it is not the date that the student saw. */
  const refuse = () => {
    workspaceActions.sayEventChanged()
    goBack()
  }

  const write = async (
    request: SeriesRequest,
    asked: AskedQuestion,
    answer: SeriesAnswer,
    times: number,
  ): Promise<boolean> => {
    const result = await workspaceActions.editSeries(request, asked, answer)
    // The student was told, and the question stays.
    if (!result) return false
    if (result.status === "saved") {
      const { shown, undo } = result
      selection.follow(shown, request)
      const scope = scopeOf(asked.question, answer) ?? { dates: 1 }
      onSaved(doneMessage(t, deed, scope), async () => {
        if ((await undo()) && shown) selection.goBack(shown, request)
      })
      return true
    }
    const again = result.asked
    if (again && again.question.ask !== "nothing") {
      setPending({
        request,
        asked: again,
        answer: pickIn(again.question, answer),
        session,
        times: times + 1,
        isNew: true,
      })
      return false
    }
    refuse()
    return false
  }

  const start = async (request: SeriesRequest) => {
    isWriting.current = false
    const saved = await workspaceActions.askSeries(request)
    if (!saved) return false
    const asked = saved.value
    if (!asked) {
      workspaceActions.sayEventChanged()
      return false
    }
    const answer = pickIn(asked.question)
    if (asked.question.ask === "nothing")
      return write(request, asked, answer, 0)
    setPending({
      request,
      asked,
      answer,
      session,
      times: 0,
      isNew: true,
    })
    return false
  }

  const confirm = async (shown: Pending) => {
    const { request, asked, answer, times, isNew } = shown
    if (isWriting.current || isNew) return
    // It stays until it is answered: closed at once, "Enregistrer" would take the press.
    if (isOver) return refuse()
    isWriting.current = true
    // Once it is written, the page still shows while its sheet closes.
    const isSaved = await write(latestOf(request), asked, answer, times)
    isWriting.current = isSaved
  }

  const pageOf = (shown: Pending): SheetPage => {
    const { asked, answer, times } = shown
    const { question } = asked
    const onConfirm = () => void confirm(shown)
    return {
      title: (
        <span id={titleId}>{questionTitle(t, question, deed, title)}</span>
      ),
      children: (
        <SeriesQuestionUI
          key={times}
          asked={asked}
          answer={answer}
          onChange={(picked) => setPending({ ...shown, answer: picked })}
          onConfirm={onConfirm}
          titleId={titleId}
          hasChanged={times > 0}
        />
      ),
      actions: (
        <SeriesAnswersUI
          question={question}
          deed={deed}
          answer={answer}
          onCancel={goBack}
          onConfirm={onConfirm}
          // Not for the first one: it would be read as a button that nobody can use.
          isClosed={shown.isNew && times > 0}
        />
      ),
      onBack: goBack,
    }
  }

  return {
    start,
    // It stays while the sheet closes, once all is written.
    page: pending?.session === session ? pageOf(pending) : null,
    openerRef,
  }
}
