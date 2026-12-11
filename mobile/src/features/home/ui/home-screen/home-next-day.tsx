import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Icon, ListRow, ListSection } from "@/design"
import { formatClockTime } from "@/features/calendar/data"
import type { NextActiveDay } from "@/features/home/data"
import { IconSize, Radii, useTheme } from "@/theme"

import { countsLabel } from "./agenda-columns"
import { HomeSectionHeader } from "./home-section"
import { nextDayLabels } from "./next-day-labels"

export type HomeNextDayCardProps = {
  nextDay: NextActiveDay
  now: Date
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
}

const ICON_BADGE_SIZE = 34

/**
 * Distinct grouped card for the next active school day, shown calmly below
 * Tasks while today still has classes. Tapping opens that day in Calendar.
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
  const labels = nextDayLabels(
    t,
    nextDay,
    now,
    locale,
    displayZone,
    uses24HourClock,
  )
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
        <ListRow
          key="next-day"
          testID="home-next-day-line"
          label={labels.title}
          subtitle={subtitle}
          hint={t("home.comingUp.dayHint")}
          leading={{
            element: (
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
            ),
            width: ICON_BADGE_SIZE,
          }}
          trailing="chevron"
          onPress={() => onOpenDay(nextDay.day)}
        />
      </ListSection>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginBottom: 0 },
  iconBadge: {
    width: ICON_BADGE_SIZE,
    height: ICON_BADGE_SIZE,
    borderRadius: Radii.medium,
    alignItems: "center",
    justifyContent: "center",
  },
})
