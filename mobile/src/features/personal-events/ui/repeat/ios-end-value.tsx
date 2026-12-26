import { REPEAT_LIMITS } from "@timecalendar/client-core/events"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { DateTimePicker, IosStepper } from "@/components/chrome"
import { ThemedText } from "@/design"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { Spacing } from "@/theme"

import { dayOfPicker, pickerDateOf } from "./end-day-picker"
import type { Reader } from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"

// The control has the name: beside it, the words are not read a second time.
const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const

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
  const { end, day } = form
  if (end.by === "date") {
    const label = t("personalEvents.repeat.end.until")
    // When the start moved after the end, the picker still shows the end that is wrong.
    const isBeforeStart = end.day !== null && end.day < day
    return (
      <Row label={label}>
        <DateTimePicker
          testID={`${testID}-day`}
          mode="date"
          alignment="trailing"
          accessibilityLabel={label}
          themeVariant={themeVariant}
          value={pickerDateOf(end.day ?? day)}
          {...(isBeforeStart ? {} : { minimumDate: pickerDateOf(day) })}
          onValueChange={(_event, date) =>
            onPick({ ...picked, end: { by: "date", day: dayOfPicker(date) } })
          }
        />
      </Row>
    )
  }
  if (end.by === "times") {
    const count = t("personalEvents.repeat.end.count", { count: end.times })
    return (
      <Row label={t("personalEvents.repeat.end.after")}>
        <View style={styles.number}>
          <ThemedText {...HIDDEN}>{count}</ThemedText>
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
        </View>
      </Row>
    )
  }
  return null
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <ThemedText {...HIDDEN} style={styles.label}>
        {label}
      </ThemedText>
      <View style={styles.control}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  // The control goes under its label when the text is too large.
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: Spacing.three,
    rowGap: Spacing.two,
  },
  label: { flexShrink: 1 },
  control: { flexGrow: 1, flexShrink: 0, alignItems: "flex-end" },
  number: { flexDirection: "row", alignItems: "center", gap: Spacing.twoHalf },
})
