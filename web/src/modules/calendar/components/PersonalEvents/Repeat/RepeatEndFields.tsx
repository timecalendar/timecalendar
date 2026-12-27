import Box from "@mui/material/Box"
import FormHelperText from "@mui/material/FormHelperText"
import Typography from "@mui/material/Typography"
import {
  type Day,
  offeredLastClass,
  REPEAT_LIMITS,
  type RepeatEnd,
  type RepeatForm,
  type RepeatValues,
  withEndOfKind,
} from "@timecalendar/client-core/events"
import {
  AppButton,
  DateField,
  NumberStepper,
  SegmentedControl,
} from "@timecalendar/design/components"
import { type Ref, useId, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import { dateOfYear, wholeDate } from "../../../business/repeatFormWords"

const KINDS = ["never", "date", "times"] as const satisfies RepeatEnd["by"][]
/** What nobody can see in the field itself is said at once. */
const SAID_AT_ONCE: readonly (RepeatForm["error"] | undefined)[] = [
  "tooManyTimes",
]

const strong = {
  strong: (
    <Box
      component="strong"
      sx={{ color: "text.primary", fontWeight: 600, whiteSpace: "nowrap" }}
    />
  ),
}

export type RepeatEndFieldsProps = {
  /** What the student picked since the form opened. */
  values: RepeatValues
  onChange: (values: RepeatValues) => void
  /** What it gives. */
  form: RepeatForm
  /** The day of the last class of the timetable. */
  lastClass: Day | null
  /** The form was saved, and refused. */
  showsErrors: boolean
  fieldsRef: Ref<HTMLElement>
}

/** Until when an event repeats: for ever, until a day, or a number of times. */
export function RepeatEndFields({
  values,
  onChange,
  form,
  lastClass,
  showsErrors,
  fieldsRef,
}: RepeatEndFieldsProps) {
  const { end, start, dates, error } = form
  const { t, i18n } = useTranslation("repeat")
  const { language } = i18n
  const id = useId()
  const groupRef = useRef<HTMLDivElement>(null)
  const [wasLeft, setWasLeft] = useState(false)

  const pick = (by: RepeatEnd["by"]) => {
    setWasLeft(false)
    onChange(withEndOfKind(values, by, form))
  }
  const change = (next: RepeatEnd) => onChange({ ...values, end: next })

  const isShown = wasLeft || showsErrors || SAID_AT_ONCE.includes(error)
  const wrong =
    error === null || error === "noDates" || !isShown ? null : t(`end.${error}`)
  const isLastSaid = end.by === "times" || !dates?.isLastOnEnd

  const offered = offeredLastClass(values, form, lastClass)
  const takeLastClass = (last: Day) => {
    change({ by: "date", day: last })
    // The button goes away. A phone would open the picker of the date.
    groupRef.current
      ?.querySelector<HTMLElement>("[aria-pressed='true']")
      ?.focus()
  }

  return (
    <Box ref={groupRef}>
      <Typography
        component="p"
        aria-hidden
        // As the label that the other fields have on their border.
        sx={{
          mx: "14px",
          mb: 1.5,
          fontSize: "0.75rem",
          color: "text.secondary",
        }}
      >
        {t("end.label")}
      </Typography>
      <SegmentedControl
        variant="field"
        label={t("end.label")}
        value={end.by}
        onChange={pick}
        options={KINDS.map((value) => ({ value, label: t(`end.${value}`) }))}
      />
      <Box ref={fieldsRef} onBlur={() => setWasLeft(true)}>
        {end.by === "date" && (
          <DateField
            label={t("end.until")}
            value={end.day ?? ""}
            onChange={(value) =>
              change({ by: "date", day: value === "" ? null : value })
            }
            min={start}
            required
            error={wrong !== null}
            aria-describedby={id}
            sx={{ mt: 4 }}
          />
        )}
        {end.by === "times" && (
          <Box sx={{ mt: 3, width: "11rem", maxWidth: "100%" }}>
            <NumberStepper
              aria-label={t("end.times")}
              aria-describedby={id}
              unit={(times) => t("end.unit", { times })}
              value={end.times}
              onChange={(times) => change({ by: "times", times })}
              min={1}
              max={REPEAT_LIMITS.times}
            />
          </Box>
        )}
      </Box>
      {/* Always there: a screen reader says what changes in it. */}
      <Box role="status" id={id}>
        {wrong !== null ? (
          <FormHelperText error sx={{ mx: "14px" }}>
            {wrong}
          </FormHelperText>
        ) : (
          dates && (
            <FormHelperText sx={{ mx: "14px", fontSize: "0.8125rem" }}>
              {end.by === "date" && (
                <Box component="span" sx={{ display: "block" }}>
                  <Trans
                    t={t}
                    i18nKey="end.events"
                    values={{ count: dates.count }}
                    components={strong}
                  />
                </Box>
              )}
              {end.by === "date" && isLastSaid && " "}
              {isLastSaid && (
                <Box component="span" sx={{ display: "block" }}>
                  <Trans
                    t={t}
                    i18nKey="end.last"
                    values={{ date: wholeDate(dates.last, language) }}
                    components={strong}
                  />
                </Box>
              )}
            </FormHelperText>
          )
        )}
      </Box>
      {offered !== null && (
        <AppButton
          variant="outlined"
          size="small"
          onClick={() => takeLastClass(offered)}
          sx={{ mt: 2 }}
        >
          {t("end.lastClass", {
            date: dateOfYear(new Date(`${offered}T12:00:00`), language),
          })}
        </AppButton>
      )}
    </Box>
  )
}
