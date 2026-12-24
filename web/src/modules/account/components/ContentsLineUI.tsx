import Typography from "@mui/material/Typography"
import type { Contents } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"

export type ContentsLineUIProps = {
  title?: string
  contents: Contents
}

/** "L3 Info · 4 personal events, 7 tasks". What is empty is not counted. */
export function ContentsLineUI({ title, contents }: ContentsLineUIProps) {
  const { t } = useTranslation("account")
  const { calendars, personalEvents, tasks, subjects } = contents
  const counts = [
    personalEvents > 0 && t("joining.events", { count: personalEvents }),
    tasks > 0 && t("joining.tasks", { count: tasks }),
  ].filter(Boolean)
  const names = calendars.join(", ")
  const text =
    [names, counts.join(", ")].filter(Boolean).join(" · ") ||
    (subjects > 0 && t("joining.subjects", { count: subjects }))
  if (!text) return null
  return (
    <Typography sx={{ overflowWrap: "anywhere" }}>
      {title && <strong>{title} </strong>}
      {text}
    </Typography>
  )
}
