import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import type { Theme } from "@mui/material/styles"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { memo, useCallback } from "react"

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
  /** Preformatted accessible label, avoiding per-render date-fns calls. */
  ariaLabel?: string
  /** Precomputed day-of-month number. */
  dayNumber?: number
  onSelect: (date: Date) => void
}

const cellSx = (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  return {
    display: "flex",
    justifyContent: "center",
    backgroundColor: "transparent",
    "&[data-active-week='true']": {
      backgroundColor: palette.bg.sunken,
    },
    "&[data-column='0']": {
      borderStartStartRadius: 8,
      borderEndStartRadius: 8,
    },
    "&[data-column='6']": {
      borderStartEndRadius: 8,
      borderEndEndRadius: 8,
    },
  }
}

const dayButtonSx = (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  return {
    position: "relative",
    width: 30,
    height: 30,
    borderRadius: "50%",
    fontSize: "0.75rem",
    fontWeight: 500,
    fontVariantNumeric: "tabular-nums",
    color: palette.fg.subtle,
    backgroundColor: "transparent",
    boxShadow: "none",
    "&[data-in-month='true']": {
      color: palette.fg.default,
    },
    "&[data-today='true']": {
      fontWeight: 750,
      color: palette.accent.fg,
      boxShadow: `inset 0 0 0 1.5px ${palette.accent.default}`,
    },
    "&[data-selected='true']": {
      fontWeight: 750,
      color: palette.fg.onAccent,
      backgroundColor: palette.accent.default,
      boxShadow: "none",
    },
    "&:hover": {
      backgroundColor: palette.border.subtle,
    },
    "&[data-selected='true']:hover": {
      backgroundColor: palette.accent.hover,
    },
    "&.Mui-focusVisible": {
      outline: `2px solid ${palette.border.focus}`,
      outlineOffset: 1,
    },
    "&[data-busy='true']::after": {
      content: '""',
      position: "absolute",
      bottom: 3,
      left: "50%",
      width: 3,
      height: 3,
      marginLeft: "-1.5px",
      borderRadius: "50%",
      backgroundColor: palette.fg.subtle,
    },
    "&[data-busy='true'][data-selected='true']::after": {
      backgroundColor: palette.fg.onAccent,
    },
  }
}

/** One day of the mini month: ringed today, filled when selected. */
export const MiniMonthDayUI = memo(function MiniMonthDayUI({
  date,
  column,
  inMonth,
  today,
  selected,
  inActiveWeek,
  busy,
  ariaLabel,
  dayNumber,
  onSelect,
}: MiniMonthDayUIProps) {
  const handleClick = useCallback(() => onSelect(date), [onSelect, date])
  const label = ariaLabel ?? format(date, "EEEE d MMMM yyyy", { locale: fr })
  const day = dayNumber ?? date.getDate()

  return (
    <Box sx={cellSx} data-active-week={inActiveWeek} data-column={column}>
      <ButtonBase
        onClick={handleClick}
        aria-label={label}
        aria-current={today ? "date" : undefined}
        sx={dayButtonSx}
        data-in-month={inMonth}
        data-today={today}
        data-selected={selected}
        data-busy={busy}
      >
        {day}
      </ButtonBase>
    </Box>
  )
})
