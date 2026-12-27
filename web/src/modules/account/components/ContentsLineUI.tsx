import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { Contents } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"

export type ContentsLineUIProps = {
  title?: string
  contents: Contents
}

/**
 * The calendars, and under them "4 personal events, 7 tasks". What is empty is
 * not counted. The rest is only named when there is nothing else: the text is
 * never missing.
 */
export function ContentsLineUI({ title, contents }: ContentsLineUIProps) {
  const { t } = useTranslation("account")
  const { calendars, personalEvents, tasks, subjects, classMarks } = contents
  const list = (...counts: (string | false)[]) =>
    counts.filter(Boolean).join(", ")
  const counts = list(
    personalEvents > 0 && t("joining.events", { count: personalEvents }),
    tasks > 0 && t("joining.tasks", { count: tasks }),
  )
  const names = calendars.join(", ")
  const text =
    names ||
    counts ||
    list(
      subjects > 0 && t("joining.subjects", { count: subjects }),
      classMarks > 0 && t("joining.classMarks", { count: classMarks }),
    )
  if (!text) return null
  return (
    <Typography sx={{ overflowWrap: "anywhere" }}>
      {title && <strong>{title} </strong>}
      {text}
      {names && counts && " "}
      {names && counts && (
        <Box component="span" sx={{ display: "block" }}>
          {counts}
        </Box>
      )}
    </Typography>
  )
}
