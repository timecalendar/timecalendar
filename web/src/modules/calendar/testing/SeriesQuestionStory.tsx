import { ResponsiveSheet } from "@timecalendar/design/components"
import type { SeriesAnswer } from "@timecalendar/client-core/events"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  questionTitle,
  scopesOf,
  type SeriesDeed,
} from "../business/scopeWords"
import { SeriesAnswersUI } from "../components/PersonalEvents/SeriesAnswersUI"
import { SeriesQuestionUI } from "../components/PersonalEvents/SeriesQuestionUI"
import type { AskedQuestion } from "../store/seriesEdits"

export type SeriesQuestionStoryProps = {
  asked: AskedQuestion
  deed: SeriesDeed
  hasChanged?: boolean
  onConfirm: (answer: SeriesAnswer) => void
  onCancel: () => void
}

/** The question in its panel, as the details and the form show it. */
export function SeriesQuestionStory({
  asked,
  deed,
  hasChanged = false,
  onConfirm,
  onCancel,
}: SeriesQuestionStoryProps) {
  const { t } = useTranslation("calendar")
  const titleId = useId()
  const { question } = asked
  const [answer, setAnswer] = useState(scopesOf(question)[0]?.answer ?? "this")
  const confirm = () => onConfirm(answer)
  return (
    <ResponsiveSheet
      open
      onClose={onCancel}
      width={460}
      title={
        <span id={titleId}>
          {questionTitle(t, question, deed, "Entraînement de basket")}
        </span>
      }
      actions={
        <SeriesAnswersUI
          question={question}
          deed={deed}
          answer={answer}
          onCancel={onCancel}
          onConfirm={confirm}
        />
      }
    >
      <SeriesQuestionUI
        asked={asked}
        answer={answer}
        onChange={setAnswer}
        onConfirm={confirm}
        titleId={titleId}
        hasChanged={hasChanged}
      />
    </ResponsiveSheet>
  )
}
