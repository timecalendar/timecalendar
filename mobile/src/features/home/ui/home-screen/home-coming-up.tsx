import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  ColorDot,
  EVENT_ACCENT_BAR_WIDTH,
  joinRowName,
  ListRow,
  ListSection,
  ThemedText,
} from "@/design"
import { formatFullDay } from "@/features/calendar/data"
import { formatHomeDayParts, type NextActiveDay } from "@/features/home/data"
import {
  type Countdown,
  joinDot,
  type TasksSummary,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { ColorDotSize, Spacing } from "@/theme"

import { AGENDA_COLUMN_GAP, type AgendaColumns } from "./agenda-columns"
import { ColumnGlyph, ColumnLeading } from "./column-leading"
import { nextDayLabels } from "./next-day-labels"

// The day's course colors drawn on the agenda's bar axis, at most this many.
const MAX_DAY_DOTS = 4

export type HomeComingUpProps = {
  /** The next active day as one row; undefined when Home lists it instead. */
  nextDay: NextActiveDay | undefined
  now: Date
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
  onOpenTasks: () => void
}

// One inset-grouped card for what comes after today: the next day that has
// events (it skips empty weekends and holidays) and the Tasks & exams hub.
export function HomeComingUp({
  nextDay,
  now,
  columns,
  locale,
  displayZone,
  uses24HourClock,
  onOpenDay,
  onOpenTasks,
}: HomeComingUpProps) {
  const { t } = useTranslation()
  return (
    <ListSection title={t("home.comingUp.title")} testID="home-coming-up">
      {nextDay === undefined ? null : (
        <NextDayRow
          key="next-day"
          nextDay={nextDay}
          now={now}
          columns={columns}
          locale={locale}
          displayZone={displayZone}
          uses24HourClock={uses24HourClock}
          onPress={() => onOpenDay(nextDay.day)}
        />
      )}
      <TasksRow key="tasks" columns={columns} onPress={onOpenTasks} />
    </ListSection>
  )
}

// The distinct course colors of the day's events that take place.
function dayColors(nextDay: NextActiveDay): string[] {
  const colors = new Set<string>()
  for (const event of nextDay.events) {
    if (colors.size === MAX_DAY_DOTS) break
    if (!event.canceled) colors.add(event.color)
  }
  return [...colors]
}

// The next active day folded into one row while today still has classes: the
// first class's start over the weekday in the time column ("08:00" / "Mon"),
// "Monday · 4 classes until 17:00", then where the day starts.
function NextDayRow({
  nextDay,
  now,
  columns,
  locale,
  displayZone,
  uses24HourClock,
  onPress,
}: {
  nextDay: NextActiveDay
  now: Date
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onPress: () => void
}) {
  const { t } = useTranslation()
  const labels = nextDayLabels(
    t,
    nextDay,
    now,
    locale,
    displayZone,
    uses24HourClock,
  )
  const colors = dayColors(nextDay)
  return (
    <ListRow
      testID="home-next-day"
      // At accessibility sizes the time column gives way to the text, which
      // then names the whole span itself.
      label={joinDot([
        labels.dayName,
        columns.stacked ? labels.spokenSummary : labels.summary,
      ])}
      subtitle={labels.subtitle}
      leading={
        columns.stacked
          ? undefined
          : {
              element: (
                <DayColumn
                  day={nextDay.day}
                  start={labels.start}
                  colors={colors}
                  columns={columns}
                  locale={locale}
                  displayZone={displayZone}
                />
              ),
              width: columns.leadingWidth,
            }
      }
      accessibilityLabel={joinRowName([
        formatFullDay(nextDay.day, locale, displayZone),
        labels.spokenSummary,
        labels.subtitle,
      ])}
      hint={t("home.comingUp.dayHint")}
      trailing="chevron"
      onPress={onPress}
    />
  )
}

function examCountdown(t: TFunction, countdown: Countdown): string {
  switch (countdown.kind) {
    case "today":
      return t("home.tasks.examToday")
    case "tomorrow":
      return t("home.tasks.examTomorrow")
    case "days":
      return t("home.tasks.examInDays", { count: countdown.days })
  }
}

function tasksDetail(t: TFunction, summary: TasksSummary): string | undefined {
  const exam =
    summary.nextExam === undefined
      ? undefined
      : examCountdown(t, summary.nextExam.countdown)
  // Nothing due adds no line: the screen keeps one zero-data message.
  if (summary.open === 0 && exam === undefined) return undefined
  return joinDot([
    summary.open > 0
      ? t("home.tasks.open", { count: summary.open })
      : undefined,
    summary.overdue > 0
      ? t("tasksHub.summary.overdue", { count: summary.overdue })
      : undefined,
    exam,
  ])
}

// Reads the hub itself (open, overdue and the next exam), so its live queries
// stay with the row that shows them.
function TasksRow({
  columns,
  onPress,
}: {
  columns: AgendaColumns
  onPress: () => void
}) {
  const { t } = useTranslation()
  const { summary, ready } = useTasksHub()
  return (
    <ListRow
      testID="home-tasks"
      label={t("tasksHub.summary.title")}
      subtitle={ready ? tasksDetail(t, summary) : undefined}
      leading={
        columns.stacked
          ? undefined
          : {
              element: (
                <ColumnGlyph
                  ios="checklist"
                  android="checklist"
                  columns={columns}
                />
              ),
              width: columns.leadingWidth,
            }
      }
      hint={t("tasksHub.summary.hint")}
      trailing="chevron"
      onPress={onPress}
    />
  )
}

// The time column of the next day's row: the first class's start over the
// weekday ("08:00" / "Mon"), or the weekday over the date for a day of
// all-day items.
function DayColumn({
  day,
  start,
  colors,
  columns,
  locale,
  displayZone,
}: {
  day: Date
  start: string | undefined
  colors: readonly string[]
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
}) {
  const { weekday, date } = formatHomeDayParts(day, locale, displayZone)
  return (
    <ColumnLeading columns={columns}>
      <View style={{ width: columns.timeWidth }}>
        <ThemedText
          testID="home-next-day-start"
          type="label"
          numberOfLines={1}
          style={start === undefined ? undefined : styles.tabular}
        >
          {start ?? weekday}
        </ThemedText>
        <ThemedText type="footnote" tone="secondary" numberOfLines={1}>
          {start === undefined ? date : weekday}
        </ThemedText>
      </View>
      {/* The day's course colors, centered on the agenda's bar axis. */}
      <View testID="home-next-day-dots" style={styles.dots}>
        {colors.map((color) => (
          <ColorDot key={color} color={color} size="small" />
        ))}
      </View>
    </ColumnLeading>
  )
}

const DOT_OFFSET =
  AGENDA_COLUMN_GAP - (ColorDotSize.small - EVENT_ACCENT_BAR_WIDTH) / 2

const styles = StyleSheet.create({
  dots: { marginStart: DOT_OFFSET, gap: Spacing.half },
  tabular: { fontVariant: ["tabular-nums"] },
})
