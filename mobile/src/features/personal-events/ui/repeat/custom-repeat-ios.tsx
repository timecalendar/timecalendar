import { REPEAT_LIMITS } from "@timecalendar/client-core/events"
import type { RepeatDraft } from "@timecalendar/client-core/events"
import { StyleSheet } from "react-native"

import { IosMenuRow, IosStepper } from "@/components/chrome"
import {
  haptics,
  KeyboardSafeActionLayout,
  ListCell,
  ListRow,
  ListSection,
  ThemedText,
} from "@/design"
import { ResponsiveContentWidths, Spacing } from "@/theme"

import {
  type CustomRepeatSummary,
  customRepeatSummary,
  intervalText,
  type RepeatUnit,
  unitNames,
  weekdaysOf,
} from "./custom-repeat-words"
import { IosControlRow } from "./ios-control-row"
import type { Reader } from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"
import { useRepeatDraft } from "./use-repeat-draft"
import { useSpokenChange } from "./use-spoken-change"

/** The page of an iPhone, in the cards of the sheet. Back is all that is left to do. */
export function CustomRepeatIos({
  repeat: { form, picked, onPick, read },
  reader,
  testID,
}: {
  repeat: FormRepeat
  reader: Reader
  testID: string
}) {
  const { t } = reader
  const { draft, change } = useRepeatDraft(form)
  const { every, unit, weekdays } = draft
  const pick = (parts: Partial<RepeatDraft>) =>
    onPick({ ...picked, choice: change(parts) })

  const units = unitNames(reader)
  const pickedDays = new Set(weekdays)
  const interval = intervalText(draft, reader)
  const intervalLabel = t("personalEvents.repeat.page.interval")
  const summary = customRepeatSummary(read, picked, reader)
  // The form under the page says what else changed, such as the months that are skipped.
  useSpokenChange(
    [summary.rule, summary.next].filter((text) => text !== null).join(". "),
  )

  return (
    <KeyboardSafeActionLayout
      testID={`${testID}-page`}
      contentContainerStyle={styles.page}
    >
      <ListSection
        testID={`${testID}-rule`}
        footer={<Summary summary={summary} testID={`${testID}-summary`} />}
      >
        <ListCell testID={`${testID}-unit-cell`} padded={false}>
          <IosMenuRow<RepeatUnit>
            testID={`${testID}-unit`}
            label={t("personalEvents.repeat.page.frequency")}
            valueLabel={units.find(({ value }) => value === unit)?.label ?? ""}
            value={unit}
            groups={[units]}
            onPick={(next) => pick({ unit: next })}
          />
        </ListCell>
        <ListCell testID={`${testID}-every-cell`}>
          <IosControlRow label={intervalLabel} value={interval}>
            <IosStepper
              testID={`${testID}-every`}
              label={intervalLabel}
              valueLabel={interval}
              value={every}
              min={1}
              max={REPEAT_LIMITS.every}
              onChange={(next) => pick({ every: next })}
            />
          </IosControlRow>
        </ListCell>
      </ListSection>
      {unit === "week" ? (
        <ListSection
          title={t("personalEvents.repeat.page.days")}
          testID={`${testID}-days`}
        >
          {weekdaysOf(reader).map(({ day, name }) => {
            const isPicked = pickedDays.has(day)
            return (
              <ListRow
                key={day}
                testID={`${testID}-day-${day}`}
                label={name}
                selected={isPicked}
                onPress={() => {
                  const next = isPicked
                    ? weekdays.filter((other) => other !== day)
                    : [...weekdays, day]
                  // The last one stays: a week without a day is no answer.
                  if (next.length === 0) return
                  haptics.selection()
                  pick({ weekdays: next })
                }}
              />
            )
          })}
        </ListSection>
      ) : null}
    </KeyboardSafeActionLayout>
  )
}

function Summary({
  summary: { rule, next, skips, error },
  testID,
}: {
  summary: CustomRepeatSummary
  testID: string
}) {
  return (
    <>
      <ThemedText testID={testID} type="label">
        {rule}
      </ThemedText>
      {[next, skips].map((text) =>
        text === null ? null : (
          <ThemedText key={text} type="footnote" tone="secondary">
            {text}
          </ThemedText>
        ),
      )}
      {error === null ? null : (
        <ThemedText type="footnote" themeColor="error">
          {error}
        </ThemedText>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  // The same margins as the form under it.
  page: {
    maxWidth: ResponsiveContentWidths.readable + 2 * Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
  },
})
