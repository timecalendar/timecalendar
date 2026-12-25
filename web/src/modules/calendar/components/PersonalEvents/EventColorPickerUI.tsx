import { useTranslation } from "react-i18next"
import { EVENT_COLORS } from "@timecalendar/client-core/events"
import { ColorSwatches } from "@timecalendar/design/components"

const isSameColor = (a: string, b: string) =>
  a.toUpperCase() === b.toUpperCase()

export type EventColorPickerUIProps = {
  value: string
  /** The event's colour when the form opened, offered even if it is no preset. */
  initialColor: string
  onChange: (color: string) => void
}

/** The colours of a personal event. */
export function EventColorPickerUI({
  value,
  initialColor,
  onChange,
}: EventColorPickerUIProps) {
  const { t } = useTranslation("calendar")
  const colors = [
    ...(EVENT_COLORS.some(({ hex }) => isSameColor(hex, initialColor))
      ? []
      : [
          {
            value: initialColor,
            label: t("personalEvents.form.currentColor"),
          },
        ]),
    ...EVENT_COLORS.map(({ hex, name }) => ({
      value: hex,
      label: t(`personalEvents.colors.${name}`),
    })),
  ]
  const label = t("personalEvents.form.color")
  return (
    <ColorSwatches
      label={label}
      title={label}
      value={value}
      onChange={onChange}
      colors={colors}
    />
  )
}
