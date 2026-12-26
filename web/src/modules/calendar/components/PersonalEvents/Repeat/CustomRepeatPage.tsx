import Box from "@mui/material/Box"
import MenuItem from "@mui/material/MenuItem"
import Stack from "@mui/material/Stack"
import { useTheme } from "@mui/material/styles"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import useMediaQuery from "@mui/material/useMediaQuery"
import {
  choiceOfDraft,
  type Day,
  draftOf,
  REPEAT_LIMITS,
  type RepeatChoice,
  type RepeatDraft,
  type RepeatForm,
  type Weekday,
} from "@timecalendar/client-core/events"
import { NumberStepper, WeekdayPicker } from "@timecalendar/design/components"
import { useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { CustomRepeatSummaryUI } from "./CustomRepeatSummaryUI"

const UNITS = [
  "day",
  "week",
  "month",
  "year",
] as const satisfies RepeatDraft["unit"][]

const LABEL = { component: "p", variant: "label" } as const

export type CustomRepeatPageProps = {
  /** The id of its form, for the button that applies it. */
  formId: string
  /** What "Répéter" says, or null when the event does not repeat. */
  choice: RepeatChoice | null
  /** The day that the choices name. */
  day: Day
  /** What this choice gives. */
  readChoice: (choice: RepeatChoice) => RepeatForm
  onApply: (choice: RepeatChoice) => void
}

/** A rule that is none of the lines of "Répéter". */
export function CustomRepeatPage({
  formId,
  choice,
  day,
  readChoice,
  onApply,
}: CustomRepeatPageProps) {
  const { t } = useTranslation("repeat")
  const [everyId, daysId] = [useId(), useId()]
  const pageRef = useRef<HTMLFormElement>(null)
  const theme = useTheme()
  const isPhone = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true })
  const [draft, setDraft] = useState(() => draftOf(choice, day))
  const { every, unit, weekdays } = draft
  const change = (parts: Partial<RepeatDraft>) =>
    setDraft({ ...draft, ...parts })

  // Not in the number on a phone, whose keyboard would hide the page.
  const [startsInNumber] = useState(!isPhone)
  useEffect(() => {
    const page = pageRef.current
    const start = startsInNumber ? page?.querySelector("input") : page
    start?.focus()
  }, [startsInNumber])

  const picked = choiceOfDraft(draft, day)

  return (
    <Stack
      component="form"
      ref={pageRef}
      id={formId}
      tabIndex={-1}
      aria-label={t("page.title")}
      noValidate
      spacing={5}
      onSubmit={(event) => {
        event.preventDefault()
        onApply(picked)
      }}
      sx={{ pt: 2.5, pb: 2, outline: "none" }}
    >
      <Box role="group" aria-labelledby={everyId}>
        <Typography
          {...LABEL}
          id={everyId}
          sx={{ mb: 1.5, color: "text.secondary" }}
        >
          {t(`page.every.${unit}`)}
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2.5 }}>
          <Box sx={{ flex: "1 1 8rem" }}>
            <NumberStepper
              aria-labelledby={everyId}
              value={every}
              onChange={(value) => change({ every: value })}
              min={1}
              max={REPEAT_LIMITS.every}
            />
          </Box>
          <TextField
            select
            size="small"
            value={unit}
            onChange={(event) =>
              change({ unit: event.target.value as RepeatDraft["unit"] })
            }
            slotProps={{
              select: { SelectDisplayProps: { "aria-label": t("page.unit") } },
            }}
            sx={{ flex: { xs: "1 1 8rem", sm: "2 1 8rem" } }}
          >
            {UNITS.map((name) => (
              <MenuItem key={name} value={name}>
                {t(`page.units.${name}`, { every })}
              </MenuItem>
            ))}
          </TextField>
        </Box>
      </Box>

      {unit === "week" && (
        <Box>
          <Typography
            {...LABEL}
            id={daysId}
            sx={{ mb: 1.5, color: "text.secondary" }}
          >
            {t("page.days")}
          </Typography>
          <WeekdayPicker
            value={weekdays}
            onChange={(value) => change({ weekdays: value as Weekday[] })}
            labelledBy={daysId}
          />
        </Box>
      )}

      <CustomRepeatSummaryUI form={readChoice(picked)} />
    </Stack>
  )
}
