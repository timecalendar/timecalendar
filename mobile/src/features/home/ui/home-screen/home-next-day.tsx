import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { Icon, Separator, ThemedText } from "@/design"
import type { NextActiveDay } from "@/features/home/data"
import {
  IconSize,
  MinTouchTarget,
  PageRhythm,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import { nextDayLabels } from "./next-day-labels"

export type HomeNextDayLineProps = {
  nextDay: NextActiveDay
  now: Date
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
}

// Whisper-quiet Tomorrow Compass shown at the bottom of Home while today still
// has active classes: one calm line naming the next school day's start time and
// count so it can never be mistaken for today's schedule. Once today finishes,
// the next day moves up onto the Focal Stage and this row disappears.
export function HomeNextDayLine({
  nextDay,
  now,
  locale,
  displayZone,
  uses24HourClock,
  onOpenDay,
}: HomeNextDayLineProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const ios = Platform.OS === "ios"
  const labels = nextDayLabels(
    t,
    nextDay,
    now,
    locale,
    displayZone,
    uses24HourClock,
  )
  return (
    <View style={styles.container}>
      <Separator />
      <Pressable
        testID="home-next-day-line"
        accessibilityRole="link"
        accessibilityLabel={labels.line}
        accessibilityHint={t("home.comingUp.dayHint")}
        onPress={() => onOpenDay(nextDay.day)}
        android_ripple={ios ? undefined : { color: theme.ripple }}
        style={({ pressed }) => [
          styles.line,
          ios && pressed ? styles.pressed : null,
        ]}
      >
        <View style={styles.labelWrap}>
          <ThemedText type="callout" tone="secondary">
            {labels.line}
          </ThemedText>
        </View>
        <Icon
          ios="chevron.right"
          android="arrow_forward"
          size={IconSize.small}
          color={theme.textSecondary}
          scaling="fixed"
        />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    marginTop: PageRhythm.sectionGap,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    minHeight: MinTouchTarget,
    paddingVertical: Spacing.two,
  },
  labelWrap: { flex: 1 },
  pressed: { opacity: StateOpacity.pressed },
})
