import AddRounded from "@mui/icons-material/AddRounded"
import RemoveRounded from "@mui/icons-material/RemoveRounded"
import Box from "@mui/material/Box"
import FormHelperText from "@mui/material/FormHelperText"
import { isSameDay } from "date-fns"
import { useId, type Ref } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, DateField } from "@timecalendar/design/components"
import { dayAfter } from "./dateTimeText"
import { TimeFieldUI } from "./TimeFieldUI"
import { useEndDay } from "./useEndDay"
import { useMomentText } from "./useMomentText"

type Moment = {
  /** An invalid date while its fields are incomplete. */
  value: Date
  onChange: (value: Date) => void
  error: string | undefined
  /** The field that the form points at when this moment is wrong. */
  inputRef: Ref<HTMLInputElement>
}

export type EventTimeFieldsUIProps = {
  start: Moment
  end: Moment
  /** The second date went away: the end can now be before the start. */
  onEndsSameDay: () => void
}

/** "02:00 PM" is wider than "14:00": the times then have a line of their own. */
const has12Hours = () =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions()
    .hour12 === true

/** In rem, so that a large text puts the fields one above the other, uncut. */
const widthsOf = (hasEndDate: boolean) => {
  const alone = "1 1 100%"
  const besideOneTime = "1.25 1 max(12.75rem, 52%)"
  const besideTwoTimes = has12Hours() ? alone : "1 1 12.75rem"
  return {
    date: {
      flex: { xs: alone, sm: hasEndDate ? besideOneTime : besideTwoTimes },
    },
    time: {
      flex: { xs: "1 1 6rem", sm: hasEndDate ? "1 1 7rem" : "2 1 5.5rem" },
    },
  }
}

/**
 * When an event starts and ends, in the browser's own fields: one line while it
 * ends the same day, with a second date once it does not. On a phone each date
 * has its own line.
 */
export function EventTimeFieldsUI({
  start,
  end,
  onEndsSameDay,
}: EventTimeFieldsUIProps) {
  const { t } = useTranslation("calendar")
  const errorId = useId()
  const starts = useMomentText(start.value, start.onChange)
  const ends = useMomentText(end.value, end.onChange)
  const isComplete = starts.isComplete && ends.isComplete
  const day = useEndDay(
    isComplete ? isSameDay(start.value, end.value) : undefined,
  )

  const changeEndTime = (time: string) =>
    ends.change(
      day.isShown || !starts.isComplete
        ? { time }
        : { time, date: starts.text.date },
    )
  const openEndDate = () => {
    day.open()
    ends.change({
      date: dayAfter(starts.isComplete ? starts.text.date : ends.text.date),
    })
  }
  const closeEndDate = () => {
    day.close()
    ends.change({ date: starts.text.date || ends.text.date })
    if (isComplete) onEndsSameDay()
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
  const widths = widthsOf(day.isShown)

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          columnGap: { xs: 2, sm: 3 },
          rowGap: 4,
        }}
      >
        <DateField
          {...stateOf(start)}
          label={day.isShown ? names.startDate : t("personalEvents.form.date")}
          aria-label={names.startDate}
          value={starts.text.date}
          onChange={(date) => starts.change({ date })}
          inputRef={start.inputRef}
          required
          sx={widths.date}
        />
        <TimeFieldUI
          {...stateOf(start)}
          label={day.isShown ? names.startTime : t("personalEvents.form.start")}
          aria-label={names.startTime}
          value={starts.text.time}
          onChange={(time) => starts.change({ time })}
          sx={widths.time}
        />
        {day.isShown && (
          <DateField
            {...stateOf(end)}
            label={names.endDate}
            value={ends.text.date}
            onChange={(date) => {
              // It stays under the hand that types the day of the start in it.
              day.open()
              ends.change({ date })
            }}
            inputRef={end.inputRef}
            required
            sx={widths.date}
          />
        )}
        <TimeFieldUI
          {...stateOf(end)}
          label={day.isShown ? names.endTime : t("personalEvents.form.end")}
          aria-label={names.endTime}
          value={ends.text.time}
          onChange={changeEndTime}
          inputRef={day.isShown ? undefined : end.inputRef}
          sx={widths.time}
        />
      </Box>
      {errors.map((error, rank) => (
        <FormHelperText key={error} id={`${errorId}-${rank}`} error>
          {error}
        </FormHelperText>
      ))}
      <AppButton
        variant="text"
        size="small"
        onClick={day.isShown ? closeEndDate : openEndDate}
        startIcon={day.isShown ? <RemoveRounded /> : <AddRounded />}
        // Its sign is under the text of the fields.
        sx={{ mt: 1, mb: -1.5, ml: -0.5, fontWeight: 500 }}
      >
        {t(`personalEvents.form.${day.isShown ? "sameDay" : "otherDay"}`)}
      </AppButton>
    </Box>
  )
}
