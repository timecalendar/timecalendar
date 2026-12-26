import { useTranslation } from "react-i18next"
import { ColorSwatches } from "@timecalendar/design/components"
import { CALENDAR_COLORS } from "../../store/workspaceDefaults"

/** The colours of a calendar. */
export function ColorSwatchesUI({
  value,
  onChange,
  hideLabel = false,
  disabled = false,
}: {
  value: string
  onChange: (color: string) => void
  /** Keeps the label for screen readers only, under a title that says it. */
  hideLabel?: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation("calendar")
  const label = t("addCalendar.color.label")
  return (
    <ColorSwatches
      label={label}
      title={hideLabel ? undefined : label}
      value={value}
      onChange={onChange}
      disabled={disabled}
      colors={CALENDAR_COLORS.map((color, index) => ({
        value: color,
        label: t("addCalendar.color.option", { index: index + 1 }),
      }))}
    />
  )
}
