import {
  type AskedQuestion,
  isRemoval,
  type SeriesDeed,
} from "@timecalendar/client-core/events"
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import { AppButton, SheetAnswers } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"
import { confirmLabel } from "../../business/scopeWords"
import type { SeriesQuestionUIProps } from "./SeriesQuestionUI"

export type SeriesAnswersUIProps = Pick<
  SeriesQuestionUIProps,
  "answer" | "onConfirm"
> & {
  question: AskedQuestion["question"]
  deed: SeriesDeed
  onCancel: () => void
  /** The question just changed: it takes no answer for a moment. */
  isClosed?: boolean
}

/** The buttons of the question: the one that acts says how many events go. */
export function SeriesAnswersUI({
  question,
  deed,
  answer,
  onCancel,
  onConfirm,
  isClosed = false,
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
        // It keeps the focus, which a disabled button loses.
        aria-disabled={isClosed}
        onClick={onConfirm}
        onKeyDown={(event) => {
          // A key held down since the page before is not an answer.
          if (event.key === "Enter" && event.repeat) event.preventDefault()
        }}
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
