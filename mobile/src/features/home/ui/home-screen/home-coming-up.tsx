import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  ColorDot,
  Icon,
  joinRowName,
  ListRow,
  ListSection,
  ThemedText,
} from "@/design"
import { formatFullDay } from "@/features/calendar/data"
import { formatHomeDayParts, type NextActiveDay } from "@/features/home/data"
import {
  type Countdown,
  joinParts,
  type TasksSummary,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { IconSize, Spacing, useTheme } from "@/theme"

import type { AgendaColumns } from "./agenda-columns"
import { nextDayLabels } from "./next-day-labels"

// The day's course colors under its badge, at most this many.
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

// The next active day folded into one row while today still has classes: a
// compact day badge ("Mon" over "14", the day's course dots under it), the
// day's span ("4 classes, 08:00 – 17:00"), then where the day starts.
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
      // The badge names the day; at accessibility sizes it gives way to the
      // text, which then names the day itself.
      label={
        columns.stacked
          ? joinParts([labels.dayName, labels.spokenSummary])
          : labels.spokenSummary
      }
      subtitle={labels.subtitle}
      leading={
        columns.stacked
          ? undefined
          : {
              element: (
                <DayBadge
                  day={nextDay.day}
                  colors={colors}
                  width={columns.badgeWidth}
                  locale={locale}
                  displayZone={displayZone}
                />
              ),
              width: columns.badgeWidth,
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
  return joinParts([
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
              element: <TasksGlyph width={columns.badgeWidth} />,
              width: columns.badgeWidth,
            }
      }
      hint={t("tasksHub.summary.hint")}
      trailing="chevron"
      onPress={onPress}
    />
  )
}

// The next day's row leads with a compact badge, like a calendar date tile:
// the weekday over the day of the month, then the day's course colors in one
// line of small dots.
function DayBadge({
  day,
  colors,
  width,
  locale,
  displayZone,
}: {
  day: Date
  colors: readonly string[]
  width: number
  locale: "fr" | "en"
  displayZone: string
}) {
  const { weekday, dayOfMonth } = formatHomeDayParts(day, locale, displayZone)
  return (
    <View testID="home-next-day-badge" style={[styles.slot, { width }]}>
      <ThemedText
        type="footnote"
        tone="secondary"
        numberOfLines={1}
        style={styles.centered}
      >
        {weekday}
      </ThemedText>
      <ThemedText
        testID="home-next-day-date"
        type="headline"
        numberOfLines={1}
        style={[styles.centered, styles.tabular]}
      >
        {dayOfMonth}
      </ThemedText>
      {colors.length === 0 ? null : (
        <View testID="home-next-day-dots" style={styles.dots}>
          {colors.map((color) => (
            <ColorDot key={color} color={color} size="small" />
          ))}
        </View>
      )}
    </View>
  )
}

// The Tasks & exams glyph, centered in the same slot as the day badge so both
// rows' text starts on one column.
function TasksGlyph({ width }: { width: number }) {
  const theme = useTheme()
  return (
    <View testID="home-tasks-glyph" style={[styles.slot, { width }]}>
      <Icon
        ios="checklist"
        android="checklist"
        size={IconSize.large}
        color={theme.textSecondary}
        scaling="fixed"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  slot: { alignItems: "center", justifyContent: "center" },
  centered: { textAlign: "center" },
  dots: { flexDirection: "row", gap: Spacing.half, marginTop: Spacing.half },
  tabular: { fontVariant: ["tabular-nums"] },
})
