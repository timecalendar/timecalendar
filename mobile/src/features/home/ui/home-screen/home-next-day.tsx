import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { useListPalette } from "@/components/chrome"
import { Icon, joinRowName, ListCell, ListSection, ThemedText } from "@/design"
import { formatClockTime } from "@/features/calendar/data"
import {
  formatHomeFullDate,
  isTomorrow,
  type NextActiveDay,
} from "@/features/home/data"
import {
  ChevronMaxFontScale,
  IconSize,
  ListGeometry,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import { countsLabel } from "./agenda-columns"
import { HomeSectionHeader } from "./home-section"

export type HomeNextDayCardProps = {
  nextDay: NextActiveDay
  now: Date
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
}

const ICON_BADGE_SIZE = 34
const ROW_PADDING_VERTICAL =
  Platform.OS === "ios"
    ? ListGeometry.ios.rowPaddingVertical
    : ListGeometry.android.rowPaddingVertical

/**
 * Distinct grouped card for the next active school day, shown calmly below
 * Tasks while today still has classes. Shares the exact card title/subtitle
 * typography (`label` + `footnote`) and full-bleed press ripple of Upcoming
 * exams and Tasks. Tapping opens that day in Calendar.
 */
export function HomeNextDayCard({
  nextDay,
  now,
  locale,
  displayZone,
  uses24HourClock,
  onOpenDay,
}: HomeNextDayCardProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const palette = useListPalette()
  const title = isTomorrow(nextDay.day, now, displayZone)
    ? t("home.nextDay.tomorrow")
    : formatHomeFullDate(nextDay.day, locale, displayZone)
  const counts =
    countsLabel(t, nextDay.counts) ??
    t("home.comingUp.eventCount", { count: nextDay.events.length })
  const subtitle =
    nextDay.firstTimedStart === undefined
      ? counts
      : t("home.nextDay.startsAt", {
          time: formatClockTime(
            nextDay.firstTimedStart,
            locale,
            displayZone,
            uses24HourClock,
          ),
          counts,
        })

  return (
    <View testID="home-next-day">
      <HomeSectionHeader
        testID="home-next-day-header"
        title={t("home.nextDay.sectionTitle")}
      />
      <ListSection testID="home-next-day-card" style={styles.section}>
        <ListCell
          key="next-day"
          testID="home-next-day-cell"
          leadingWidth={ICON_BADGE_SIZE}
          padded={false}
        >
          <Pressable
            testID="home-next-day-line"
            accessibilityRole="button"
            accessibilityLabel={joinRowName([title, subtitle])}
            accessibilityHint={t("home.comingUp.dayHint")}
            onPress={() => onOpenDay(nextDay.day)}
            android_ripple={
              Platform.OS === "ios"
                ? undefined
                : { color: theme.ripple, foreground: true }
            }
            style={({ pressed }) => [
              styles.row,
              pressed && Platform.OS === "ios" ? styles.pressed : null,
            ]}
          >
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <Icon
                ios="calendar"
                android="calendar_month"
                size={IconSize.medium}
                color={theme.text}
                scaling="fixed"
              />
            </View>
            <View style={styles.text}>
              <ThemedText
                type="label"
                numberOfLines={2}
                style={{ color: palette.text }}
              >
                {title}
              </ThemedText>
              <ThemedText
                type="footnote"
                numberOfLines={2}
                style={[styles.tabular, { color: palette.textSecondary }]}
              >
                {subtitle}
              </ThemedText>
            </View>
            <Icon
              ios="chevron.forward"
              android="chevron_right"
              size={IconSize.medium}
              color={theme.textTertiary}
              scaling="text"
              maxFontSizeMultiplier={ChevronMaxFontScale}
            />
          </Pressable>
        </ListCell>
      </ListSection>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginBottom: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: MinTouchTarget,
    gap: ListGeometry.leadingGap,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingVertical: ROW_PADDING_VERTICAL,
  },
  iconBadge: {
    width: ICON_BADGE_SIZE,
    height: ICON_BADGE_SIZE,
    borderRadius: Radii.medium,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: Spacing.half },
  tabular: { fontVariant: ["tabular-nums"] },
  pressed: { opacity: StateOpacity.pressed },
})
