import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import { AppButton, SheetAnswers } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"
import {
  confirmLabel,
  isRemoval,
  type SeriesDeed,
} from "../../business/scopeWords"
import type { AskedQuestion } from "../../store/seriesEdits"
import type { SeriesQuestionUIProps } from "./SeriesQuestionUI"

export type SeriesAnswersUIProps = Pick<
  SeriesQuestionUIProps,
  "answer" | "onConfirm"
> & {
  question: AskedQuestion["question"]
  deed: SeriesDeed
  onCancel: () => void
}

/** The buttons of the question: the one that acts says how many events go. */
export function SeriesAnswersUI({
  question,
  deed,
  answer,
  onCancel,
  onConfirm,
}: SeriesAnswersUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <SheetAnswers
      cancel={
        <AppButton variant="text" onClick={onCancel}>
          {t("personalEvents.scope.cancel")}
        </AppButton>
      }
    >
      <AppButton
        // Without rows to pick from, this is where the keyboard starts.
        autoFocus={question.ask === "confirm"}
        onClick={onConfirm}
        {...(isRemoval(question, deed) && {
          color: "error",
          startIcon: <DeleteOutlineRounded />,
        })}
      >
        {confirmLabel(t, question, deed, answer)}
      </AppButton>
    </SheetAnswers>
  )
}
