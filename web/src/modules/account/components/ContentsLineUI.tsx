import Box from "@mui/material/Box"
import type { Contents } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"

export type ContentsLineUIProps = {
  contents: Contents
  /** When there is nothing at all. */
  empty: string
}

/**
 * The calendars, and under them "4 personal events, 7 tasks". What is empty is
 * not counted. The rest is only named when there is nothing else.
 */
export function ContentsLineUI({ contents, empty }: ContentsLineUIProps) {
  const { t } = useTranslation("account")
  const { calendars, personalEvents, tasks, subjects, classMarks } = contents
  const list = (...counts: (string | false)[]) =>
    counts.filter(Boolean).join(", ")
  const counts = list(
    personalEvents > 0 && t("joining.events", { count: personalEvents }),
    tasks > 0 && t("joining.tasks", { count: tasks }),
  )
  const names = calendars.join(", ")
  if (names && counts)
    return (
      <>
        {names}{" "}
        <Box component="span" sx={{ display: "block" }}>
          {counts}
        </Box>
      </>
    )
  return (
    names ||
    counts ||
    list(
      subjects > 0 && t("joining.subjects", { count: subjects }),
      classMarks > 0 && t("joining.classMarks", { count: classMarks }),
    ) ||
    empty
  )
}
