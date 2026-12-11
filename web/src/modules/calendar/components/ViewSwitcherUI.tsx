import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import { useTranslation } from "react-i18next"
import type { CalendarViewMode } from "../types"

const VIEW_OPTIONS: readonly {
  value: CalendarViewMode
  shortcut: string
}[] = [
  { value: "workWeek", shortcut: "5" },
  { value: "week", shortcut: "W" },
  { value: "day", shortcut: "D" },
  { value: "agenda", shortcut: "A" },
]

/** The segmented view control: four views on desktop, day and agenda on phones. */
export function ViewSwitcherUI({
  mobile,
  view,
  onChange,
}: {
  mobile: boolean
  view: CalendarViewMode
  onChange: (view: CalendarViewMode) => void
}) {
  const { t } = useTranslation("calendar")
  const options = mobile
    ? VIEW_OPTIONS.filter(
        (option) => option.value === "day" || option.value === "agenda",
      )
    : VIEW_OPTIONS
  const selectedView = mobile && view !== "agenda" ? "day" : view

  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={selectedView}
      onChange={(_, value: CalendarViewMode | null) => {
        if (value) onChange(value)
      }}
      aria-label={t("views.label")}
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          flexShrink: 0,
          bgcolor: palette.bg.sunken,
          borderRadius: "10px",
          p: "3px",
          gap: "2px",
          "& .MuiToggleButton-root": {
            border: 0,
            borderRadius: "8px !important",
            px: { xs: 2, md: 3 },
            py: 1,
            fontSize: "0.8125rem",
            fontWeight: 650,
            lineHeight: 1.4,
            color: palette.fg.muted,
            textTransform: "none",
            "&.Mui-selected": {
              color: palette.fg.default,
              bgcolor: palette.bg.surface,
              boxShadow: palette.elevation.sm,
            },
            "&.Mui-selected:hover": { bgcolor: palette.bg.surface },
          },
        }
      }}
    >
      {options.map((option) => (
        <ToggleButton
          key={option.value}
          value={option.value}
          aria-keyshortcuts={option.shortcut}
        >
          {t(`views.${option.value}`)}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}
