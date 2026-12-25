import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import { visuallyHidden } from "@mui/utils"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { useTranslation } from "react-i18next"

export type WeekStripDayUIProps = {
  date: Date
  selected: boolean
  today: boolean
  /** The day has courses: a dot under its number. */
  busy: boolean
  onSelect: (date: Date) => void
}

/** One day of the phone week strip: initial, number and a busy dot. */
export function WeekStripDayUI({
  date,
  selected,
  today,
  busy,
  onSelect,
}: WeekStripDayUIProps) {
  const { t } = useTranslation("calendar")
  const day = format(date, "EEEE d MMMM", { locale: fr })
  return (
    <ButtonBase
      aria-pressed={selected}
      aria-current={today ? "date" : undefined}
      onClick={() => onSelect(date)}
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        const color = today ? palette.accent.fg : palette.fg.default
        return {
          flexDirection: "column",
          gap: 0.5,
          py: 1.5,
          borderRadius: `${theme.design.radius.md}px`,
          color: selected ? palette.fg.onAccent : color,
          backgroundColor: selected ? palette.accent.default : "transparent",
          "&.Mui-focusVisible": {
            outline: `2px solid ${palette.border.focus}`,
            outlineOffset: 1,
          },
        }
      }}
    >
      <Box component="span" sx={visuallyHidden}>
        {busy ? t("dayView.busyDayLabel", { day }) : day}
      </Box>
      <Typography
        component="span"
        aria-hidden
        sx={{
          fontSize: "0.6875rem",
          fontWeight: 600,
          // On the main colour it needs all of its white.
          opacity: selected ? 1 : 0.85,
          textTransform: "capitalize",
        }}
      >
        {format(date, "EEEEE", { locale: fr })}
      </Typography>
      <Typography
        component="span"
        aria-hidden
        sx={{ fontSize: "1rem", fontWeight: 750, lineHeight: 1.1 }}
      >
        {format(date, "d")}
      </Typography>
      <Box
        aria-hidden
        sx={{
          width: 5,
          height: 5,
          borderRadius: "50%",
          bgcolor: busy
            ? selected
              ? "fg.onAccent"
              : "accent.default"
            : "transparent",
        }}
      />
    </ButtonBase>
  )
}
