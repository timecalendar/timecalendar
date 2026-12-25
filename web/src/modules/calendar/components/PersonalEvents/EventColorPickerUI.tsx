import Box from "@mui/material/Box"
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
  return (
    // As high as a field, next to its icon.
    <Box sx={{ py: 1.5 }}>
      <ColorSwatches
        label={t("personalEvents.form.color")}
        value={value}
        onChange={onChange}
        colors={EVENT_COLORS.map(({ hex, name }) => ({
          value: hex,
          label: t(`personalEvents.colors.${name}`),
        }))}
      />
    </Box>
  )
}
