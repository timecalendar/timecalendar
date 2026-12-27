import {
  REPEAT_LIMITS,
  type RepeatChoice,
  type RepeatDraft,
  type Weekday,
} from "@timecalendar/client-core/events"
import { Stack } from "expo-router"
import type { ReactNode } from "react"
import { Keyboard, StyleSheet, useWindowDimensions, View } from "react-native"

import {
  AndroidNumberField,
  AndroidRoundDays,
  AndroidSelectField,
  useHeaderActions,
} from "@/components/chrome"
import { haptics, KeyboardSafeActionLayout, ThemedText } from "@/design"
import { Radii, Spacing, useTheme } from "@/theme"

import {
  type CustomRepeatSummary,
  customRepeatSummary,
  type RepeatUnit,
  unitOptions,
  weekdaysOf,
} from "./custom-repeat-words"
import type { Reader } from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"
import { useRepeatDraft } from "./use-repeat-draft"

/** The page of Android: the form changes only with "Appliquer". */
export function CustomRepeatAndroid({
  repeat: { form, picked, read },
  reader,
  onApply,
  testID,
}: {
  repeat: FormRepeat
  reader: Reader
  onApply: (choice: RepeatChoice) => void
  testID: string
}) {
  const { t } = reader
  const { width, fontScale } = useWindowDimensions()
  const { draft, choice, readChoice, change } = useRepeatDraft(form)
  const { every, unit, weekdays } = draft
  const everyLabel = t(`personalEvents.repeat.page.every.${unit}`)
  const applyLabel = t("personalEvents.repeat.end.apply")
  const headerActions = useHeaderActions({
    right: [
      {
        label: applyLabel,
        accessibilityLabel: applyLabel,
        testID: `${testID}-apply`,
        accented: true,
        onPress: () => {
          Keyboard.dismiss()
          onApply(readChoice())
        },
      },
    ],
  })
  const update = (parts: Partial<RepeatDraft>) => void change(parts)

  return (
    <KeyboardSafeActionLayout
      testID={`${testID}-page`}
      contentContainerStyle={styles.page}
    >
      <Stack.Screen options={headerActions} />
      <Group title={everyLabel}>
        <View style={styles.interval}>
          <AndroidNumberField
            testID={`${testID}-every`}
            label={everyLabel}
            value={every}
            onChange={(next) => update({ every: next })}
            min={1}
            max={REPEAT_LIMITS.every}
            decreaseLabel={t("personalEvents.repeat.end.decrease")}
            increaseLabel={t("personalEvents.repeat.end.increase")}
          />
          <View style={[styles.unit, { flexBasis: UNIT_WIDTH * fontScale }]}>
            <AndroidSelectField<RepeatUnit>
              testID={`${testID}-unit`}
              label={t("personalEvents.repeat.page.unit")}
              value={unit}
              options={unitOptions(reader, every)}
              onSelect={(next) => {
                haptics.selection()
                update({ unit: next })
              }}
            />
          </View>
        </View>
      </Group>
      {unit === "week" ? (
        <Group title={t("personalEvents.repeat.page.days")}>
          <View style={width < ROOM_FOR_A_WEEK && styles.narrowWeek}>
            <AndroidRoundDays
              testID={`${testID}-days`}
              days={weekdaysOf(reader)}
              picked={weekdays}
              onChange={(next) => {
                haptics.selection()
                update({ weekdays: next as Weekday[] })
              }}
            />
          </View>
        </Group>
      ) : null}
      <Summary
        summary={customRepeatSummary(read, { ...picked, choice }, reader)}
        testID={`${testID}-summary`}
      />
    </KeyboardSafeActionLayout>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <ThemedText type="label" tone="secondary" accessibilityRole="header">
        {title}
      </ThemedText>
      {children}
    </View>
  )
}

/** TalkBack reads it again when a choice changes it. */
function Summary({
  summary: { rule, next, skips, error },
  testID,
}: {
  summary: CustomRepeatSummary
  testID: string
}) {
  const theme = useTheme()
  return (
    <View
      testID={testID}
      accessible
      accessibilityLiveRegion="polite"
      style={[styles.summary, { backgroundColor: theme.backgroundElement }]}
    >
      <ThemedText type="headline">{rule}</ThemedText>
      {[next, skips].map((text) =>
        text === null ? null : (
          <ThemedText key={text} type="callout" tone="secondary">
            {text}
          </ThemedText>
        ),
      )}
      {error === null ? null : (
        <ThemedText type="callout" themeColor="error">
          {error}
        </ThemedText>
      )}
    </View>
  )
}

// "semaines" with its arrow. The field goes under the number when it has less: so it
// never shrinks. Yoga counts the only child that grows and shrinks as 0 wide, and
// would keep it on the line, cut.
const UNIT_WIDTH = 140
// Seven targets of 48 dp fit with the margins of the page, which `AndroidRoundDays`
// enters by 4 on each side. A narrower window takes 16 instead of 24 for that row.
const ROOM_FOR_A_WEEK = 7 * 48 + 2 * (Spacing.four - 4)

const styles = StyleSheet.create({
  page: { gap: Spacing.four },
  group: { gap: Spacing.two },
  interval: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.three },
  unit: { flexGrow: 1, flexShrink: 0, maxWidth: "100%" },
  narrowWeek: { marginHorizontal: Spacing.three - Spacing.four },
  summary: {
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radii.large,
  },
})
