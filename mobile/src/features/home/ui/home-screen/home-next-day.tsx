import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { ListRow, ThemedText } from "@/design"
import type { CalendarEvent } from "@/features/calendar/data"
import type { ChecklistProgressMap } from "@/features/event-checklists"
import type { NextActiveDay, NextDayPreview } from "@/features/home/data"
import { MinTouchTarget, Spacing, StateOpacity, useTheme } from "@/theme"

import {
  ALL_DAY,
  type AgendaColumns,
  type AgendaRowTime,
  timedRowTime,
} from "./agenda-columns"
import { HomeAgendaRow } from "./home-agenda-row"
import type { HomeEventCommands } from "./home-event-menu"
import { HomeDayCard, homeCanvasBleed, HomeSectionHeader } from "./home-section"
import { nextDayLabels } from "./next-day-labels"

export type HomeNextDayLineProps = {
  nextDay: NextActiveDay
  now: Date
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
}

// While today still runs, the next day is one quiet line under today's card:
// when it starts and what it holds. Its rows would read as more of today, so
// they wait until today is over, when the day takes the card itself.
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
      {/* A full-width row, not a text button: the whole line opens the day. */}
      <View>
        <ThemedText type="callout" tone="secondary">
          {`${labels.line} ›`}
        </ThemedText>
      </View>
    </Pressable>
  )
}

export type HomeNextDayProps = {
  nextDay: NextActiveDay
  preview: NextDayPreview
  /**
   * Primary once today has no class left (a free day, or its evening): the
   * day then takes the screen's card. Otherwise it follows today on the canvas.
   */
  primary: boolean
  now: Date
  examIds: ReadonlySet<string>
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
}

// The next active day (it skips empty weekends and holidays) listed with the
// very rows today uses, so one event reads one way on Home: the time column,
// the course bar, the title and room. A quiet header names the day and its
// span; its trailing link opens that day in the Calendar.
export function HomeNextDay({
  nextDay,
  preview,
  primary,
  now,
  examIds,
  checklistProgress,
  commands,
  columns,
  locale,
  displayZone,
  uses24HourClock,
  onOpenDay,
}: HomeNextDayProps) {
  const { t } = useTranslation()
  const labels = nextDayLabels(
    t,
    nextDay,
    now,
    locale,
    displayZone,
    uses24HourClock,
  )
  const timed = timedRowTime(locale, displayZone, uses24HourClock)
  const row = (event: CalendarEvent, time: AgendaRowTime) => (
    <HomeAgendaRow
      key={event.id}
      event={event}
      time={time}
      columns={columns}
      exam={examIds.has(event.id)}
      testIDPrefix="home-next"
      progress={checklistProgress.get(event.id)}
      commands={commands}
    />
  )
  const open = () => onOpenDay(nextDay.day)
  const rows = (
    <View style={styles.rows}>
      {preview.allDay.map((event) => row(event, ALL_DAY))}
      {preview.timed.map((event) => row(event, timed))}
      {preview.hidden === 0 ? null : (
        <ListRow
          testID="home-next-day-more"
          label={t("home.comingUp.more", { count: preview.hidden })}
          leading={
            columns.stacked
              ? undefined
              : { element: <View />, width: columns.leadingWidth }
          }
          hint={t("home.comingUp.dayHint")}
          trailing="chevron"
          onPress={open}
        />
      )}
    </View>
  )

  return (
    <View
      testID="home-next-day-agenda"
      style={primary ? undefined : homeCanvasBleed}
    >
      <HomeSectionHeader
        testID="home-next-day-title"
        flush={primary}
        title={labels.title}
        tag={labels.tag}
        detail={labels.detail}
        action={{
          label: t("home.nextDay.open"),
          accessibilityLabel: t("home.nextDay.openLabel", {
            day: labels.dayName,
          }),
          hint: t("home.comingUp.dayHint"),
          onPress: open,
          testID: "home-next-day-open",
        }}
      />
      {primary ? (
        <HomeDayCard testID="home-next-day-card">{rows}</HomeDayCard>
      ) : (
        rows
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  rows: { gap: Spacing.half },
  line: {
    minHeight: MinTouchTarget,
    justifyContent: "center",
    marginTop: Spacing.two,
  },
  pressed: { opacity: StateOpacity.pressed },
})
