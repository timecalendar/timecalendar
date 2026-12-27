import { REPEAT_LIMITS } from "@timecalendar/client-core/events"

import { DateTimePicker, IosStepper } from "@/components/chrome"
import { useColorScheme } from "@/hooks/use-color-scheme"

import { dayOfPicker, pickerDateOf } from "./end-day-picker"
import { IosControlRow } from "./ios-control-row"
import type { Reader } from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"

/** iPhone: the date of the end or its number of times, in a row under its menu. */
export function IosEndValue({
  repeat: { form, picked, onPick },
  reader: { t },
  testID,
}: {
  repeat: FormRepeat
  reader: Reader
  testID: string
}) {
  const themeVariant = useColorScheme() === "dark" ? "dark" : "light"
  const { end, start } = form
  if (end.by === "date") {
    const label = t("personalEvents.repeat.end.until")
    // When the start moved after the end, the picker still shows the end that is wrong.
    const isBeforeStart = end.day !== null && end.day < start
    return (
      <IosControlRow label={label}>
        <DateTimePicker
          testID={`${testID}-day`}
          mode="date"
          alignment="trailing"
          accessibilityLabel={label}
          themeVariant={themeVariant}
          value={pickerDateOf(end.day ?? start)}
          {...(isBeforeStart ? {} : { minimumDate: pickerDateOf(start) })}
          onValueChange={(_event, date) =>
            onPick({ ...picked, end: { by: "date", day: dayOfPicker(date) } })
          }
        />
      </IosControlRow>
    )
  }
  if (end.by === "times") {
    const count = t("personalEvents.repeat.end.count", { count: end.times })
    return (
      <IosControlRow label={t("personalEvents.repeat.end.after")} value={count}>
        <IosStepper
          testID={`${testID}-count`}
          label={t("personalEvents.repeat.end.times")}
          valueLabel={count}
          value={end.times}
          min={1}
          max={REPEAT_LIMITS.times}
          onChange={(times) =>
            onPick({ ...picked, end: { by: "times", times } })
          }
        />
      </IosControlRow>
    )
  }
  return null
}
