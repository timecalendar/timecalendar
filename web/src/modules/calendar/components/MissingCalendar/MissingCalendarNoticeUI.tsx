import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"

export type MissingCalendarNoticeUIProps = {
  name: string
  onAddAgain: () => void
  onRemove: () => void
}

/** Under a calendar that the server no longer has: what to do about it. */
export function MissingCalendarNoticeUI({
  name,
  onAddAgain,
  onRemove,
}: MissingCalendarNoticeUIProps) {
  const { t } = useTranslation("calendar")
  const messageId = useId()
  return (
    // As wide as the row: the icon goes under the checkbox, the rest under the name.
    <Box sx={{ width: "100%", pl: 2.25, pb: 2 }}>
      <Stack direction="row" spacing={2.75} role="status">
        <WarningAmberRounded
          aria-hidden
          fontSize="small"
          sx={{ color: "warning.main", flexShrink: 0 }}
        />
        <Typography id={messageId} variant="caption" component="p">
          {t("missingCalendar.message")}
        </Typography>
      </Stack>
      <Stack
        direction="row"
        useFlexGap
        sx={{ flexWrap: "wrap", gap: 1, mt: 1.5, ml: 7.25 }}
      >
        <AppButton
          size="small"
          variant="soft"
          onClick={onAddAgain}
          aria-label={t("missingCalendar.addAgainLabel", { name })}
          aria-describedby={messageId}
        >
          {t("missingCalendar.addAgain")}
        </AppButton>
        <AppButton
          size="small"
          variant="text"
          color="error"
          startIcon={<DeleteOutlineRounded />}
          onClick={onRemove}
          aria-label={t("missingCalendar.removeLabel", { name })}
          aria-describedby={messageId}
        >
          {t("missingCalendar.remove")}
        </AppButton>
      </Stack>
    </Box>
  )
}
