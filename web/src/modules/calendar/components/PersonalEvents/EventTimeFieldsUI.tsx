import AddRounded from "@mui/icons-material/AddRounded"
import RemoveRounded from "@mui/icons-material/RemoveRounded"
import Box from "@mui/material/Box"
import FormHelperText from "@mui/material/FormHelperText"
import type { EventTime } from "@timecalendar/client-core/events"
import { useId, useLayoutEffect, useRef, type Ref } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, DateField } from "@timecalendar/design/components"
import { TimeFieldUI } from "./TimeFieldUI"
import { type ChangeTime, useEventTimeFields } from "./useEventTimeFields"

type Moment = {
  error: string | undefined
  /** The field that the form points at when this moment is wrong. */
  inputRef: Ref<HTMLInputElement>
}

export type EventTimeFieldsUIProps = {
  /** The one of the event: what the student did not type shows it. */
  now: EventTime
  /** A start or an end is an invalid date while its fields are incomplete. */
  onChange: ChangeTime
  /** The student is in one of the fields, or left it. */
  onEnter: (isHour: boolean) => void
  onLeave: () => void
  start: Moment
  end: Moment
  /** The second date went away: the end can now be before the start. */
  onEndsSameDay: () => void
}

const ROW = {
  display: "flex",
  flexWrap: "wrap",
  columnGap: 2,
  rowGap: 4,
} as const

/**
 * In rem, so that a large text puts the fields one above the other, uncut. A time
 * is never narrower than its text: where "14:00" has the room beside one date,
 * "02:00 PM" does not, and both times go to a line of their own.
 */
const widthsOf = (hasEndDate: boolean) =>
  hasEndDate
    ? {
        date: { flex: { xs: "1 1 100%", sm: "1.25 1 max(12.75rem, 52%)" } },
        time: { flex: { xs: "1 1 6rem", sm: "1 1 9rem" } },
        // Each time is in the line of its date.
        times: { display: "contents" },
      }
    : {
        date: { flex: { xs: "1 1 100%", sm: "1 1 12.75rem" } },
        time: { flex: "1 1 5.5rem" },
        times: { ...ROW, flex: { xs: "1 1 100%", sm: "2 1 auto" } },
      }

/**
 * When an event starts and ends, in the browser's own fields: one line while it
 * ends the same day, with a second date once it does not. On a phone each date
 * has its own line.
 */
export function EventTimeFieldsUI({
  now,
  onChange,
  onEnter,
  onLeave,
  start,
  end,
  onEndsSameDay,
}: EventTimeFieldsUIProps) {
  const { t } = useTranslation("calendar")
  const errorId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const times = useEventTimeFields(now, onChange)
  const { hasEndDate } = times

  const toggleEndDate = () => {
    times.toggleEndDate()
    if (hasEndDate && times.isWholeInOneDay) onEndsSameDay()
  }

  // Once, when the start and the end miss the same thing.
  const errors = [...new Set([start.error, end.error])].filter(
    (error) => error !== undefined,
  )
  const stateOf = ({ error }: Moment) => ({
    error: error !== undefined,
    "aria-describedby":
      error === undefined ? undefined : `${errorId}-${errors.indexOf(error)}`,
  })
  const names = {
    startDate: t("personalEvents.form.startDate"),
    startTime: t("personalEvents.form.startTime"),
    endDate: t("personalEvents.form.endDate"),
    endTime: t("personalEvents.form.endTime"),
  }
  const widths = widthsOf(hasEndDate)

  // The fields and the errors above it push it behind the buttons of the sheet.
  useLayoutEffect(() => {
    const button = buttonRef.current
    if (button && button === document.activeElement)
      button.scrollIntoView?.({ block: "nearest" })
  }, [hasEndDate, errors.length])

  return (
    <Box>
      <Box
        sx={ROW}
        onFocus={({ target }) =>
          onEnter(target instanceof HTMLInputElement && target.type === "time")
        }
        onBlur={() => {
          times.leaveField()
          onLeave()
        }}
      >
        <DateField
          {...stateOf(start)}
          label={hasEndDate ? names.startDate : t("personalEvents.form.date")}
          aria-label={names.startDate}
          value={times.start.date}
          onChange={(date) => times.changeStartDate(date)}
          inputRef={start.inputRef}
          required
          sx={widths.date}
        />
        <Box sx={widths.times}>
          <TimeFieldUI
            {...stateOf(start)}
            label={
              hasEndDate ? names.startTime : t("personalEvents.form.start")
            }
            aria-label={names.startTime}
            value={times.start.time}
            onChange={(time) => times.changeStartTime(time)}
            sx={widths.time}
          />
          {hasEndDate && (
            <DateField
              {...stateOf(end)}
              label={names.endDate}
              value={times.end.date}
              onChange={(date) => times.changeEnd({ date })}
              inputRef={end.inputRef}
              required
              sx={widths.date}
            />
          )}
          <TimeFieldUI
            {...stateOf(end)}
            label={hasEndDate ? names.endTime : t("personalEvents.form.end")}
            aria-label={names.endTime}
            value={times.end.time}
            onChange={(time) => times.changeEnd({ time })}
            inputRef={hasEndDate ? undefined : end.inputRef}
            sx={widths.time}
          />
        </Box>
      </Box>
      {errors.map((error, rank) => (
        <FormHelperText key={error} id={`${errorId}-${rank}`} error>
          {error}
        </FormHelperText>
      ))}
      <AppButton
        variant="text"
        size="small"
        ref={buttonRef}
        onClick={toggleEndDate}
        startIcon={hasEndDate ? <RemoveRounded /> : <AddRounded />}
        // Its sign is under the text of the fields. In view with its ring.
        sx={{
          mt: 1,
          mb: -1.5,
          ml: -0.5,
          fontWeight: 500,
          scrollMarginBlock: "0.5rem",
        }}
      >
        {t(`personalEvents.form.${hasEndDate ? "sameDay" : "otherDay"}`)}
      </AppButton>
    </Box>
  )
}
