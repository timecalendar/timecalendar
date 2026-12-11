import { useTranslation } from "react-i18next"
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import { useListPalette } from "@/components/chrome"
import { Icon, StatusView, ThemedText } from "@/design"
import {
  type CalendarEvent,
  formatClockTime,
  formatFullDay,
} from "@/features/calendar/data"
import { type ChecklistProgressMap } from "@/features/event-checklists"
import { type NextActiveDay } from "@/features/home/data"
import { UpcomingScroller } from "@/features/home/ui/upcoming-scroller"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import {
  ChevronMaxFontScale,
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

import { type HomeEventCommands } from "./home-event-menu"

interface UpcomingSectionProps {
  laneStyle: ViewStyle
  contentInset: number
  now: Date
  locale: "fr" | "en"
  displayZone: string
  events: CalendarEvent[]
  checklistProgress: ChecklistProgressMap
  // Today's TIMED events only: the shelf lists remaining timed events, so
  // "finished for today" is only true once a timed day has run out. An
  // all-day-only (or >= 24h promoted) day has nothing to finish, so it falls
  // through to tomorrow's NextDayCard instead.
  todayTimedCount: number
  nextDay: NextActiveDay | undefined
  onOpenCalendar: (day: Date) => void
  commands: HomeEventCommands
}

export function UpcomingSection({
  laneStyle,
  contentInset,
  now,
  locale,
  displayZone,
  events,
  checklistProgress,
  todayTimedCount,
  nextDay,
  onOpenCalendar,
  commands,
}: UpcomingSectionProps) {
  const { t } = useTranslation()
  const isEmpty =
    events.length === 0 && todayTimedCount === 0 && nextDay === undefined

  return (
    <View style={styles.section}>
      <View style={[laneStyle, styles.sectionHeader]}>
        {isEmpty ? (
          <StatusView
            kind="empty"
            presentation="inline"
            title={t("home.upcoming.title")}
            caption={t("home.upcoming.none")}
            testID="home-upcoming-empty"
            style={styles.emptyState}
          />
        ) : (
          <ThemedText type="sectionTitle">
            {t("home.upcoming.title")}
          </ThemedText>
        )}
        <SeeAllAction onPress={() => onOpenCalendar(now)} />
      </View>
      {events.length > 0 ? (
        <UpcomingScroller
          contentInset={contentInset}
          events={events}
          checklistProgress={checklistProgress}
          locale={locale}
          displayZone={displayZone}
          commands={commands}
        />
      ) : todayTimedCount > 0 ? (
        <View style={laneStyle}>
          <ThemedText themeColor="textSecondary">
            {t("home.upcoming.finished")}
          </ThemedText>
        </View>
      ) : nextDay !== undefined ? (
        <View style={laneStyle}>
          <NextDayCard
            day={nextDay.day}
            count={nextDay.events.length}
            firstStart={nextDay.firstTimedStart}
            locale={locale}
            displayZone={displayZone}
            onPress={() => onOpenCalendar(nextDay.day)}
          />
        </View>
      ) : null}
    </View>
  )
}

// iOS draws the forward chevron on a disclosure (the ListRow convention);
// Material has no list chevron, so Android keeps the label and its ripple.
function DisclosureChevron() {
  const theme = useTheme()
  if (Platform.OS !== "ios") return null
  return (
    <Icon
      ios="chevron.forward"
      size={IconSize.small}
      iosWeight="semibold"
      color={theme.textTertiary}
      scaling="text"
      maxFontSizeMultiplier={ChevronMaxFontScale}
    />
  )
}

// "See all" opens the calendar on today: a text button with the system pressed
// state (iOS dims, Android ripples) and, on iOS, the trailing chevron of a
// "See All ›" shelf link.
function SeeAllAction({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  const theme = useTheme()
  return (
    <Pressable
      testID="home-see-all"
      accessibilityRole="button"
      accessibilityLabel={t("home.upcoming.seeAll")}
      accessibilityHint={t("home.upcoming.seeAllHint")}
      onPress={onPress}
      android_ripple={{ color: theme.ripple, borderless: true }}
      style={({ pressed }) => [
        styles.textAction,
        Platform.OS === "ios" && pressed && styles.iosPressed,
      ]}
    >
      <ThemedText type="smallBold" themeColor="actionText">
        {t("home.upcoming.seeAll")}
      </ThemedText>
      {Platform.OS === "ios" ? (
        <Icon
          ios="chevron.forward"
          size={IconSize.small}
          iosWeight="semibold"
          color={theme.actionText}
          scaling="text"
          maxFontSizeMultiplier={ChevronMaxFontScale}
        />
      ) : null}
    </Pressable>
  )
}

function NextDayCard({
  day,
  count,
  firstStart,
  locale,
  displayZone,
  onPress,
}: {
  day: Date
  count: number
  firstStart: Date | undefined
  locale: "fr" | "en"
  displayZone: string
  onPress: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const palette = useListPalette()
  const uses24HourClock = useUses24HourClock()
  const date = formatFullDay(day, locale, displayZone)
  return (
    <Pressable
      testID="home-next-day"
      accessibilityRole="button"
      accessibilityLabel={t("home.nextDay.openLabel", { date })}
      onPress={onPress}
      android_ripple={{ color: theme.ripple, foreground: true }}
      style={({ pressed }) => [
        styles.nextDayCard,
        // The grouped card fill: white on the iOS grouped canvas, the M3
        // surfaceContainer on Android.
        { backgroundColor: palette.surface },
        Platform.OS === "ios" && pressed && styles.iosPressed,
      ]}
    >
      <View style={styles.nextDayText}>
        <ThemedText type="smallBold">
          {t("home.nextDay.count", { date, count })}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {firstStart === undefined
            ? t("home.nextDay.allDay")
            : t("home.nextDay.first", {
                time: formatClockTime(
                  firstStart,
                  locale,
                  displayZone,
                  uses24HourClock,
                ),
              })}
        </ThemedText>
      </View>
      <DisclosureChevron />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  section: { gap: Spacing.one },
  sectionHeader: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  emptyState: { flexShrink: 1 },
  textAction: {
    minWidth: MinTouchTarget,
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: Spacing.one,
  },
  nextDayCard: {
    minHeight: 72,
    padding: Spacing.three,
    borderRadius: Radii.large,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    overflow: "hidden",
  },
  nextDayText: { flex: 1, gap: Spacing.one },
  iosPressed: { opacity: StateOpacity.pressed },
})
