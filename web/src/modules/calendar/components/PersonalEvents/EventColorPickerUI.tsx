import { useTranslation } from "react-i18next"
import { EVENT_COLORS } from "@timecalendar/client-core/events"
import { ColorSwatches } from "@timecalendar/design/components"

export type EventColorPickerUIProps = {
  value: string
  onChange: (color: string) => void
}

/** The colours of a personal event. */
export function EventColorPickerUI({
  value,
  onChange,
}: EventColorPickerUIProps) {
  const { t } = useTranslation("calendar")
  const label = t("personalEvents.form.color")
  return (
    <ColorSwatches
      label={label}
      title={label}
      value={value}
      onChange={onChange}
      colors={EVENT_COLORS.map(({ hex, name }) => ({
        value: hex,
        label: t(`personalEvents.colors.${name}`),
      }))}
    />
  )
}
