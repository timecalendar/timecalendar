import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

export type MiniMonthHeaderUIProps = {
  title: string
  onPrevious: () => void
  onNext: () => void
}

/** The month title with previous / next month buttons. */
export function MiniMonthHeaderUI({
  title,
  onPrevious,
  onNext,
}: MiniMonthHeaderUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Stack direction="row" sx={{ alignItems: "center", mb: 1, pl: 2 }}>
      <Typography
        variant="label"
        component="h2"
        aria-live="polite"
        sx={{ flex: 1 }}
      >
        {title}
      </Typography>
      <IconButton
        size="small"
        aria-label={t("miniMonth.previous")}
        onClick={onPrevious}
      >
        <ChevronLeftRounded fontSize="small" />
      </IconButton>
      <IconButton
        size="small"
        aria-label={t("miniMonth.next")}
        onClick={onNext}
      >
        <ChevronRightRounded fontSize="small" />
      </IconButton>
    </Stack>
  )
}
