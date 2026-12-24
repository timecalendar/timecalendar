import ChecklistRounded from "@mui/icons-material/ChecklistRounded"
import Box from "@mui/material/Box"
import { visuallyHidden } from "@mui/utils"
import type { TaskCount } from "@timecalendar/client-core/tasks"
import { useTranslation } from "react-i18next"

/** "2/5" on a class, read as words. */
export function TaskCountUI({ count }: { count: TaskCount }) {
  const { t } = useTranslation("calendar")
  return (
    <Box
      component="span"
      sx={{
        // Holds the hidden words inside the class.
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        gap: "3px",
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
        "& > svg": { fontSize: "1.2em" },
      }}
    >
      <ChecklistRounded aria-hidden />
      <span aria-hidden>
        {count.done}/{count.total}
      </span>
      <Box component="span" sx={visuallyHidden}>
        {t("tasks.count", count)}
      </Box>
    </Box>
  )
}
