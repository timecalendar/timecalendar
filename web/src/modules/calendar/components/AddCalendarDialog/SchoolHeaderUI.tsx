import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import type { SchoolOption } from "../../types"
import { SchoolAvatarUI } from "./SchoolAvatarUI"

/** The picked school, with a way back to the list. */
export function SchoolHeaderUI({
  school,
  onBack,
}: {
  school: SchoolOption
  onBack: () => void
}) {
  const { t } = useTranslation("calendar")
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
      <IconButton
        aria-label={t("addCalendar.school.back")}
        onClick={onBack}
        size="small"
      >
        <ArrowBackRounded fontSize="small" />
      </IconButton>
      <SchoolAvatarUI school={school} />
      <Typography
        variant="title"
        component="h3"
        sx={{ minWidth: 0, overflowWrap: "anywhere" }}
      >
        {school.name}
      </Typography>
    </Stack>
  )
}
