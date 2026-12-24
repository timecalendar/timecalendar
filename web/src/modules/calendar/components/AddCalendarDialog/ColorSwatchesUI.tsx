import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { visuallyHidden } from "@mui/utils"
import { useId, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { CALENDAR_COLORS } from "../../store/workspaceDefaults"

export type CalendarColor = (typeof CALENDAR_COLORS)[number]

const ARROW_STEPS: Partial<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
}

/** A radio group of the calendar palette. */
export function ColorSwatchesUI({
  value,
  onChange,
  hideLabel = false,
}: {
  value: string
  onChange: (color: CalendarColor) => void
  /** Keeps the label for screen readers only, under a title that says it. */
  hideLabel?: boolean
}) {
  const { t } = useTranslation("calendar")
  const labelId = useId()

  const moveWithArrows = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const step = ARROW_STEPS[event.key]
    if (!step) return
    event.preventDefault()
    const count = CALENDAR_COLORS.length
    const next = (index + step + count) % count
    const swatches = event.currentTarget.parentElement?.children
    ;(swatches?.item(next) as HTMLElement | null)?.focus()
    onChange(CALENDAR_COLORS[next]!)
  }

  return (
    <Box>
      <Typography
        id={labelId}
        variant="label"
        component="p"
        sx={hideLabel ? visuallyHidden : { mb: 1.5 }}
      >
        {t("addCalendar.color.label")}
      </Typography>
      <Stack
        direction="row"
        spacing={1.5}
        role="radiogroup"
        aria-labelledby={labelId}
      >
        {CALENDAR_COLORS.map((color, index) => (
          <Box
            key={color}
            component="button"
            type="button"
            role="radio"
            aria-checked={value === color}
            aria-label={t("addCalendar.color.option", { index: index + 1 })}
            onClick={() => onChange(color)}
            onKeyDown={(event: KeyboardEvent<HTMLElement>) =>
              moveWithArrows(event, index)
            }
            sx={(theme) => ({
              width: 28,
              height: 28,
              borderRadius: "50%",
              border: 0,
              cursor: "pointer",
              backgroundColor: color,
              boxShadow:
                value === color
                  ? `0 0 0 2px ${(theme.vars ?? theme).palette.bg.surface}, 0 0 0 4px ${color}`
                  : "none",
              "&:focus-visible": {
                outline: `2px solid ${(theme.vars ?? theme).palette.border.focus}`,
                outlineOffset: 4,
              },
            })}
          />
        ))}
      </Stack>
    </Box>
  )
}
