import EventRounded from "@mui/icons-material/EventRounded"
import Box from "@mui/material/Box"
import FormHelperText from "@mui/material/FormHelperText"
import Typography from "@mui/material/Typography"
import {
  type Day,
  DEFAULT_REPEAT_TIMES,
  defaultRepeatEnd,
  isUsefulRepeatEnd,
  REPEAT_LIMITS,
  type RepeatEnd,
  type RepeatForm,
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
  form: RepeatForm
  onChange: (end: RepeatEnd) => void
  /** The student picked an end since the form opened. */
  isPicked: boolean
  /** The day of the last class of the timetable. */
  lastClass: Day | null
  /** The form was saved, and refused. */
  showsErrors: boolean
  fieldsRef: Ref<HTMLElement>
}

/** Until when an event repeats: for ever, until a day, or a number of times. */
export function RepeatEndFields({
  form: { end, start, dates, error },
  onChange,
  isPicked,
  lastClass,
  showsErrors,
  fieldsRef,
}: RepeatEndFieldsProps) {
  const { t, i18n } = useTranslation("repeat")
  const { language } = i18n
  const id = useId()
  const groupRef = useRef<HTMLDivElement>(null)
  const [wasLeft, setWasLeft] = useState(false)

  const pick = (by: RepeatEnd["by"]) => {
    setWasLeft(false)
    if (by === "date") onChange({ by, day: defaultRepeatEnd(start) })
    else if (by === "times") onChange({ by, times: DEFAULT_REPEAT_TIMES })
    else onChange({ by })
  }

  const isShown = wasLeft || showsErrors || SAID_AT_ONCE.includes(error)
  const wrong =
    error === null || error === "noDates" || !isShown ? null : t(`end.${error}`)
  const isLastSaid = end.by === "times" || !dates?.isLastOnEnd

  const offered =
    isPicked &&
    end.by === "date" &&
    lastClass !== null &&
    lastClass !== end.day &&
    isUsefulRepeatEnd(start, lastClass)
      ? lastClass
      : null
  const takeLastClass = (last: Day) => {
    onChange({ by: "date", day: last })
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
              onChange({ by: "date", day: value === "" ? null : value })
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
              onChange={(times) => onChange({ by: "times", times })}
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
                <Trans
                  t={t}
                  i18nKey="end.events"
                  values={{ count: dates.count }}
                  components={strong}
                />
              )}
              {end.by === "date" && isLastSaid && " · "}
              {isLastSaid && (
                <Trans
                  t={t}
                  i18nKey="end.last"
                  values={{ date: wholeDate(dates.last, language) }}
                  components={strong}
                />
              )}
            </FormHelperText>
          )
        )}
      </Box>
      {offered !== null && (
        <AppButton
          variant="outlined"
          size="small"
          startIcon={<EventRounded />}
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
