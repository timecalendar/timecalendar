import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Button from "@mui/material/Button"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import { useTranslation } from "react-i18next"

export type ToolbarNavigationUIProps = {
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
}

/** Desktop period navigation: previous, today, next. */
export function ToolbarNavigationUI({
  onPrevious,
  onNext,
  onToday,
}: ToolbarNavigationUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
      <Tooltip title={t("toolbar.previousTooltip")}>
        <IconButton aria-label={t("toolbar.previous")} onClick={onPrevious}>
          <ChevronLeftRounded />
        </IconButton>
      </Tooltip>
      <Button variant="outlined" size="small" onClick={onToday}>
        {t("toolbar.today")}
      </Button>
      <Tooltip title={t("toolbar.nextTooltip")}>
        <IconButton aria-label={t("toolbar.next")} onClick={onNext}>
          <ChevronRightRounded />
        </IconButton>
      </Tooltip>
    </Stack>
  )
}
