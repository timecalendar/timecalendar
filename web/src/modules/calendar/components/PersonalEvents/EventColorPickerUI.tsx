import CheckRounded from "@mui/icons-material/CheckRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { EVENT_COLORS } from "@timecalendar/client-core/events"

const isSameColor = (a: string, b: string) =>
  a.toUpperCase() === b.toUpperCase()

export type EventColorPickerUIProps = {
  value: string
  /** The event's colour when the form opened, offered even if it is no preset. */
  initialColor: string
  onChange: (color: string) => void
}

/** The colours of a personal event, one swatch each. */
export function EventColorPickerUI({
  value,
  initialColor,
  onChange,
}: EventColorPickerUIProps) {
  const { t } = useTranslation("calendar")
  const labelId = useId()
  const swatches = [
    ...(EVENT_COLORS.some(({ hex }) => isSameColor(hex, initialColor))
      ? []
      : [{ hex: initialColor, label: t("personalEvents.form.currentColor") }]),
    ...EVENT_COLORS.map(({ hex, name }) => ({
      hex,
      label: t(`personalEvents.colors.${name}`),
    })),
  ]
  return (
    <Box>
      <Typography
        id={labelId}
        variant="label"
        component="p"
        sx={{ mb: 1.5, color: "text.secondary" }}
      >
        {t("personalEvents.form.color")}
      </Typography>
      <Box
        role="group"
        aria-labelledby={labelId}
        sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}
      >
        {swatches.map(({ hex, label }) => {
          const selected = isSameColor(hex, value)
          return (
            <ButtonBase
              key={hex}
              aria-label={label}
              aria-pressed={selected}
              title={label}
              onClick={() => onChange(hex)}
              sx={(theme) => {
                const { palette } = theme.vars ?? theme
                return {
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  backgroundColor: hex,
                  color: "#FFFFFF",
                  boxShadow: selected
                    ? `0 0 0 2px ${palette.bg.raised}, 0 0 0 4px ${palette.fg.default}`
                    : "inset 0 0 0 1px rgba(0,0,0,0.12)",
                  "&.Mui-focusVisible": {
                    outline: `2px solid ${palette.border.focus}`,
                    outlineOffset: 3,
                  },
                }
              }}
            >
              {selected && <CheckRounded sx={{ fontSize: 18 }} />}
            </ButtonBase>
          )
        })}
      </Box>
    </Box>
  )
}
