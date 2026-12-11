import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { joinRowName, ListRow, ListSectionHeader } from "@/design"
import type { CalendarEvent } from "@/features/calendar/data"
import type { ChecklistProgressMap } from "@/features/event-checklists"
import {
  formatHomeDayHeading,
  type NextActiveDay,
  type NextDayPreview,
} from "@/features/home/data"
import { Spacing } from "@/theme"

import {
  ALL_DAY,
  type AgendaColumns,
  type AgendaRowTime,
  timedRowTime,
} from "./agenda-columns"
import { HomeAgendaRow } from "./home-agenda-row"
import type { HomeEventCommands } from "./home-event-menu"
import { nextDayLabels } from "./next-day-labels"

export type HomeNextDayProps = {
  nextDay: NextActiveDay
  preview: NextDayPreview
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

// Once today has no class left (a free day, or its evening), the next active
// day is what a student checks: its events are listed right here in today's
// plain rows (Sunday night shows Monday's 08:00 room with no tap), then one
// row opens that day in the Calendar.
export function HomeNextDay({
  nextDay,
  preview,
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
  const openLabel = t("home.comingUp.openInCalendar")
  const more =
    preview.hidden === 0
      ? undefined
      : t("home.comingUp.more", { count: preview.hidden })

  return (
    <View testID="home-next-day-agenda" style={styles.agenda}>
      <ListSectionHeader
        testID="home-next-day-title"
        title={formatHomeDayHeading(nextDay.day, locale, displayZone)}
        detail={labels.summary}
      />
      {preview.allDay.map((event) => row(event, ALL_DAY))}
      {preview.timed.map((event) => row(event, timed))}
      <ListRow
        testID="home-next-day-open"
        label={openLabel}
        value={more}
        accessibilityLabel={joinRowName([openLabel, more])}
        leading={
          columns.stacked
            ? undefined
            : { element: <View />, width: columns.leadingWidth }
        }
        hint={t("home.comingUp.dayHint")}
        trailing="chevron"
        onPress={() => onOpenDay(nextDay.day)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  agenda: { gap: Spacing.half },
})
