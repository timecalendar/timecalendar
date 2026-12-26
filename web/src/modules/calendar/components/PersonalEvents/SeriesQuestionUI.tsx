import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { ChoiceRows } from "@timecalendar/design/components"
import {
  type AnswerDates,
  type AskedQuestion,
  scopeOf,
  scopesOf,
  type SeriesAnswer,
} from "@timecalendar/client-core/events"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { datesText } from "../../business/scopeWords"

export type SeriesQuestionUIProps = {
  asked: AskedQuestion
  answer: SeriesAnswer
  onChange: (answer: SeriesAnswer) => void
  onConfirm: () => void
  /** The id of the title of the sheet, which names the answers. */
  titleId: string
  /** The question is not the one of before: another device or tab changed the events. */
  hasChanged?: boolean
}

/** Which dates of a series an edit is for. */
export function SeriesQuestionUI({
  asked: { question, dates, deleted },
  answer,
  onChange,
  onConfirm,
  titleId,
  hasChanged = false,
}: SeriesQuestionUIProps) {
  const { t, i18n } = useTranslation("calendar")
  const { language } = i18n
  const tasks = scopeOf(question, answer)?.tasks ?? 0
  const keepsDates = question.ask !== "nothing" && question.hasDatesThatStay

  /** The days, then how many events when there are several. */
  const linesOf = (
    about: AnswerDates | null = null,
    count: number | null = null,
  ): ReactNode[] => {
    if (!about) return []
    const text = datesText(t, language, about)
    if (count === null || count === 1) return [text]
    const events = t("personalEvents.scope.events", { count })
    return [
      text,
      about.past > 0 ? (
        <>
          {events},{" "}
          <strong>
            {t("personalEvents.scope.past", { count: about.past })}
          </strong>
        </>
      ) : (
        events
      ),
    ]
  }

  // Empty when every date that follows stays.
  const deletedLines =
    question.ask === "confirm" && question.sentence === "deleteFollowing"
      ? linesOf(deleted, question.deleted)
      : []

  return (
    <Stack spacing={3} sx={{ pt: 3, pb: 2 }}>
      {hasChanged && (
        <Alert severity="warning">
          {t("personalEvents.scope.changedMeanwhile")}
        </Alert>
      )}
      {question.ask === "choose" && (
        <ChoiceRows
          labelledBy={titleId}
          value={answer}
          onChange={onChange}
          choices={scopesOf(question).map((scope) => ({
            value: scope.answer,
            label: t(`personalEvents.scope.${scope.answer}`),
            hint: linesOf(dates[scope.answer], scope.dates),
          }))}
          autoFocus
          onEnter={onConfirm}
        />
      )}
      {deletedLines.length > 0 && (
        <Typography component="div">
          {deletedLines.map((line, rank) => (
            <div key={rank}>{line}</div>
          ))}
        </Typography>
      )}
      {keepsDates && <Typography>{t("personalEvents.scope.kept")}</Typography>}
      {/* Always there: a screen reader says what changes in it. */}
      <Box role="status" sx={tasks === 0 ? { display: "contents" } : undefined}>
        {tasks > 0 && (
          <Typography>
            {t("personalEvents.scope.tasks", { count: tasks })}
          </Typography>
        )}
      </Box>
    </Stack>
  )
}
