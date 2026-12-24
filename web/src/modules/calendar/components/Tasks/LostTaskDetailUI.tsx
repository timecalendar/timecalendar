import Typography from "@mui/material/Typography"
import { AppButton } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"
import { formatClassDate } from "../../business/dateHelpers"
import { classOfTask, type Task } from "../../business/tasks"
import { shortText } from "./shortText"

export type LostTaskDetailUIProps = {
  task: Task
  onAttach: () => void
}

/** The class that a task had, when it is known, and how to give it another one. */
export function LostTaskDetailUI({ task, onAttach }: LostTaskDetailUIProps) {
  const { t } = useTranslation("calendar")
  const copy = classOfTask(task)
  return (
    <>
      {copy && (
        <Typography
          variant="caption"
          component="p"
          sx={{ color: "text.secondary", overflowWrap: "anywhere" }}
        >
          {[copy.title.trim(), formatClassDate(copy)]
            .filter(Boolean)
            .join(" · ")}
        </Typography>
      )}
      <AppButton
        size="small"
        variant="text"
        aria-label={t("tasks.attachLabel", { text: shortText(task.text) })}
        onClick={onAttach}
        sx={{ ml: -2 }}
      >
        {t("tasks.attach")}
      </AppButton>
    </>
  )
}
