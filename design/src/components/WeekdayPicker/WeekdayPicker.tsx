import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import { useTranslation } from "react-i18next"

export type WeekdayPickerProps = {
  /** 1 is Monday, 7 is Sunday. */
  value: readonly number[]
  /** In the order of the week, and never empty. */
  onChange: (value: number[]) => void
  /** The id of the text that names the group. */
  labelledBy: string
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

const nameOf = (
  day: number,
  language: string | undefined,
  weekday: "long" | "short",
) => {
  const name = new Intl.DateTimeFormat(
    language?.startsWith("en") ? "en-US" : "fr-FR",
    {
      weekday,
      timeZone: "UTC",
    },
  ).format(Date.UTC(2024, 0, day)) // 1 January 2024 was a Monday.
  return name.charAt(0).toUpperCase() + name.slice(1).replace(".", "")
}

/**
 * One or several days of the week, Monday first. The last one that is picked
 * stays. With a large text the days take several lines.
 */
export const WeekdayPicker = ({
  value,
  onChange,
  labelledBy,
}: WeekdayPickerProps) => {
  const { i18n } = useTranslation("design")
  return (
    <ToggleButtonGroup
      size="small"
      aria-labelledby={labelledBy}
      value={value}
      onChange={(_, next: number[]) => {
        if (next.length > 0) onChange(next.toSorted((a, b) => a - b))
      }}
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          display: "grid",
          // In rem, so that a large text has fewer days on a line.
          gridTemplateColumns: "repeat(auto-fit, minmax(2.125rem, 1fr))",
          gap: { xs: 1, sm: 1.5 },
          "& .MuiToggleButton-root": {
            m: 0,
            p: 0,
            minHeight: theme.design.control.height.md,
            border: `1px solid ${palette.border.strong}`,
            borderRadius: `${theme.design.radius.md}px`,
            backgroundColor: palette.bg.surface,
            color: palette.fg.muted,
            fontSize: theme.typography.body2.fontSize,
            fontWeight: 500,
            textTransform: "none",
            "&:hover": { borderColor: palette.fg.subtle },
            "&.Mui-selected, &.Mui-selected:hover": {
              // In ink, like every choice: the accent is for the main button.
              borderColor: palette.fg.default,
              boxShadow: `inset 0 0 0 1px ${palette.fg.default}`,
              backgroundColor: palette.bg.quiet,
              color: palette.fg.default,
              fontWeight: 700,
            },
            // The high contrast mode of the system drops the grounds and the shadows.
            "@media (forced-colors: active)": {
              "&.Mui-selected, &.Mui-selected:hover": {
                forcedColorAdjust: "none",
                color: "HighlightText",
                backgroundColor: "Highlight",
              },
            },
            "&.Mui-focusVisible": {
              outline: `${theme.design.focusRing.width}px solid ${palette.border.focus}`,
              outlineOffset: theme.design.focusRing.offset,
              zIndex: 1,
            },
          },
        }
      }}
    >
      {WEEKDAYS.map((day) => (
        <ToggleButton
          key={day}
          value={day}
          aria-label={nameOf(day, i18n.language, "long")}
        >
          {nameOf(day, i18n.language, "short")}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}
