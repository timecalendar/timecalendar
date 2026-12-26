import {
  isRemoval,
  scopesOf,
  type SeriesAnswer,
} from "@timecalendar/client-core/events"
import { AccessibilityInfo } from "react-native"

import { NativeListRadioDialog } from "@/components/chrome"

import {
  confirmLabel,
  hintOf,
  notesOf,
  questionTitle,
  type Reader,
  type ShownQuestion,
} from "./scope-words"

/** Android: the answers, with the dates of each. The first one is picked in advance. */
export function SeriesQuestionDialog({
  shown,
  answer,
  reader,
  isClosed,
  onPick,
  onAnswer,
}: {
  shown: ShownQuestion
  answer: SeriesAnswer
  reader: Reader
  /** The question just changed: it takes no answer for a moment. */
  isClosed: boolean
  onPick: (answer: SeriesAnswer) => void
  onAnswer: (answer: SeriesAnswer | null) => void
}) {
  const { t } = reader
  const { asked, deed, hasChanged } = shown
  const { question } = asked
  const scopes = question.ask === "choose" ? scopesOf(question) : []
  return (
    <NativeListRadioDialog<SeriesAnswer>
      visible
      title={questionTitle(shown, reader)}
      notice={
        hasChanged ? t("personalEvents.scope.changedMeanwhile") : undefined
      }
      value={answer}
      options={scopes.map((scope) => ({
        value: scope.answer,
        label: t(`personalEvents.scope.${scope.answer}`),
        hint: hintOf(asked, scope.answer, reader),
      }))}
      notes={notesOf(asked, answer, reader)}
      cancelLabel={t("personalEvents.scope.cancel")}
      confirmLabel={confirmLabel(shown, answer, reader)}
      isDestructive={isRemoval(question, deed)}
      isConfirmDisabled={isClosed}
      testID="personal-event-scope"
      onPick={(picked) => {
        onPick(picked)
        // TalkBack stays on the answer, and the text under them changes.
        const notes = notesOf(asked, picked, reader).join(" ")
        if (notes) AccessibilityInfo.announceForAccessibility(notes)
      }}
      onSelect={onAnswer}
      onDismiss={() => onAnswer(null)}
    />
  )
}
