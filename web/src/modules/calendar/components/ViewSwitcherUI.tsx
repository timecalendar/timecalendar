import { useTranslation } from "react-i18next"
import { SegmentedControl } from "@timecalendar/design/components"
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

/** The views of the calendar: four views on desktop, day and agenda on phones. */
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
    <SegmentedControl
      label={t("views.label")}
      value={selectedView}
      onChange={onChange}
      options={options.map((option) => ({
        ...option,
        label: t(`views.${option.value}`),
      }))}
    />
  )
}
