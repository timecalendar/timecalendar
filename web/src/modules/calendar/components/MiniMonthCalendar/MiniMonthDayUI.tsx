import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import type { Theme } from "@mui/material/styles"
import { format } from "date-fns"
import { fr } from "date-fns/locale"

export type MiniMonthDayUIProps = {
  date: Date
  /** 0 (Monday) to 6: rounds the active week's tint at both ends. */
  column: number
  inMonth: boolean
  today: boolean
  selected: boolean
  inActiveWeek: boolean
  /** The day has courses: a dot under its number. */
  busy: boolean
  onSelect: (date: Date) => void
}

const textColor = (
  palette: Pick<Theme["palette"], "fg" | "accent">,
  {
    selected,
    today,
    inMonth,
  }: Pick<MiniMonthDayUIProps, "selected" | "today" | "inMonth">,
) => {
  if (selected) return palette.fg.onAccent
  if (today) return palette.accent.fg
  return inMonth ? palette.fg.default : palette.fg.subtle
}

/** One day of the mini month: ringed today, filled when selected. */
export function MiniMonthDayUI(props: MiniMonthDayUIProps) {
  const { date, column, today, selected, inActiveWeek, busy, onSelect } = props
  return (
    <Box
      sx={(theme) => ({
        display: "flex",
        justifyContent: "center",
        backgroundColor: inActiveWeek
          ? (theme.vars ?? theme).palette.bg.sunken
          : "transparent",
        borderStartStartRadius: column === 0 ? 8 : 0,
        borderEndStartRadius: column === 0 ? 8 : 0,
        borderStartEndRadius: column === 6 ? 8 : 0,
        borderEndEndRadius: column === 6 ? 8 : 0,
      })}
    >
      <ButtonBase
        onClick={() => onSelect(date)}
        aria-label={format(date, "EEEE d MMMM yyyy", { locale: fr })}
        aria-current={today ? "date" : undefined}
        sx={(theme) => {
          const palette = (theme.vars ?? theme).palette
          return {
            position: "relative",
            width: 30,
            height: 30,
            borderRadius: "50%",
            fontSize: "0.75rem",
            fontWeight: today || selected ? 750 : 500,
            fontVariantNumeric: "tabular-nums",
            color: textColor(palette, props),
            backgroundColor: selected ? palette.accent.default : "transparent",
            boxShadow:
              today && !selected
                ? `inset 0 0 0 1.5px ${palette.accent.default}`
                : "none",
            "&:hover": {
              backgroundColor: selected
                ? palette.accent.hover
                : palette.border.subtle,
            },
            "&.Mui-focusVisible": {
              outline: `2px solid ${palette.border.focus}`,
              outlineOffset: 1,
            },
            "&::after": busy
              ? {
                  content: '""',
                  position: "absolute",
                  bottom: 3,
                  left: "50%",
                  width: 3,
                  height: 3,
                  marginLeft: "-1.5px",
                  borderRadius: "50%",
                  backgroundColor: selected
                    ? palette.fg.onAccent
                    : palette.fg.subtle,
                }
              : {},
          }
        }}
      >
        {format(date, "d")}
      </ButtonBase>
    </Box>
  )
}
