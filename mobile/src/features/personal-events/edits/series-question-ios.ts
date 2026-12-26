import {
  isRemoval,
  pickIn,
  scopesOf,
  type SeriesAnswer,
} from "@timecalendar/client-core/events"
import { ActionSheetIOS, Alert } from "react-native"

import {
  answerWithDates,
  confirmLabel,
  confirmMessage,
  questionMessage,
  questionTitle,
  type Reader,
  type ShownQuestion,
} from "./scope-words"

type OnAnswer = (answer: SeriesAnswer | null) => void

/** The action sheet of the system, where nothing is picked in advance. */
function showChoices(
  shown: ShownQuestion,
  reader: Reader,
  onAnswer: OnAnswer,
): void {
  const { asked, deed } = shown
  const { question } = asked
  const answers = scopesOf(question).map(({ answer }) => answer)
  const labels = answers.map((answer) => answerWithDates(asked, answer, reader))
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

/** One answer: the alert says what it does. */
function showConfirmation(
  shown: ShownQuestion,
  reader: Reader,
  onAnswer: OnAnswer,
): void {
  const { asked, deed } = shown
  const answer = pickIn(asked.question)
  Alert.alert(
    questionTitle(shown, reader),
    confirmMessage(shown, answer, reader) || undefined,
    [
      {
        text: reader.t("personalEvents.scope.cancel"),
        style: "cancel",
        onPress: () => onAnswer(null),
      },
      {
        text: confirmLabel(shown, answer, reader),
        style: isRemoval(asked.question, deed) ? "destructive" : "default",
        onPress: () => onAnswer(answer),
      },
    ],
  )
}

/** iPhone: the question belongs to the system. */
export const showQuestion = (
  shown: ShownQuestion,
  reader: Reader,
  onAnswer: OnAnswer,
): void =>
  shown.asked.question.ask === "choose"
    ? showChoices(shown, reader, onAnswer)
    : showConfirmation(shown, reader, onAnswer)
