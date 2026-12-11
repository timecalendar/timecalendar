import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import TodayRounded from "@mui/icons-material/TodayRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ViewSwitcherUI } from "@/modules/calendar/components/ViewSwitcherUI"
import type { CalendarViewMode } from "@/modules/calendar/types"

export type PublicTimetablePeriodBarUIProps = {
  mobile: boolean
  /** The visible period, e.g. "14 – 18 déc. 2026". */
  title: string
  view: CalendarViewMode
  onChangeView: (view: CalendarViewMode) => void
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
}

/** The second header row: period navigation, the period and the views. */
export function PublicTimetablePeriodBarUI({
  mobile,
  title,
  view,
  onChangeView,
  onPrevious,
  onNext,
  onToday,
}: PublicTimetablePeriodBarUIProps) {
  const { t } = useTranslation("publicCalendar")
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: { xs: 1, md: 2 },
        minHeight: 52,
        px: { xs: 2, md: 4 },
        borderTop: "1px solid",
        borderColor: "divider",
      }}
    >
      {!mobile && (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          <Tooltip title={t("period.previousTooltip")}>
            <IconButton aria-label={t("period.previous")} onClick={onPrevious}>
              <ChevronLeftRounded />
            </IconButton>
          </Tooltip>
          <Button variant="outlined" size="small" onClick={onToday}>
            {t("period.today")}
          </Button>
          <Tooltip title={t("period.nextTooltip")}>
            <IconButton aria-label={t("period.next")} onClick={onNext}>
              <ChevronRightRounded />
            </IconButton>
          </Tooltip>
        </Stack>
      )}
      <Typography
        component="h2"
        aria-live="polite"
        sx={{
          flex: 1,
          minWidth: 0,
          ml: { xs: 2, md: 2 },
          fontSize: { xs: "0.9375rem", md: "1rem" },
          fontWeight: 700,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {title}
      </Typography>
      {mobile && (
        <Tooltip title={t("period.todayLabel")}>
          <IconButton aria-label={t("period.todayLabel")} onClick={onToday}>
            <TodayRounded />
          </IconButton>
        </Tooltip>
      )}
      <ViewSwitcherUI mobile={mobile} view={view} onChange={onChangeView} />
    </Box>
  )
}
