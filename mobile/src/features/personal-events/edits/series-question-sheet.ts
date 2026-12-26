import { isRemoval, scopesOf } from "@timecalendar/client-core/events"
import type { SeriesAnswer } from "@timecalendar/client-core/events"
import { ActionSheetIOS } from "react-native"

import {
  answerWithDates,
  confirmLabel,
  questionMessage,
  questionTitle,
  type Reader,
  type ShownQuestion,
} from "./scope-words"

/** iPhone: the action sheet of the system, where nothing is picked in advance. */
export function showQuestionSheet(
  shown: ShownQuestion,
  reader: Reader,
  onAnswer: (answer: SeriesAnswer | null) => void,
): void {
  const { asked, deed } = shown
  const { question } = asked
  const answers = scopesOf(question).map(({ answer }) => answer)
  const labels = answers.map((answer) =>
    question.ask === "choose"
      ? answerWithDates(asked, answer, reader)
      : confirmLabel(shown, answer, reader),
  )
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: questionTitle(shown, reader),
      message: questionMessage(shown, reader),
      options: [...labels, reader.t("personalEvents.scope.cancel")],
      cancelButtonIndex: answers.length,
      ...(isRemoval(question, deed) && {
        destructiveButtonIndex: answers.map((_, index) => index),
      }),
    },
    (index) => onAnswer(answers[index] ?? null),
  )
}
