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
import {
  displayEventTitle,
  formatFullDay,
  formatTimeRange,
} from "@/features/calendar/data"
import {
  formatEventStartDay,
  formatHomeDate,
  formatHomeDayParts,
  type NextActiveDay,
} from "@/features/home/data"
import {
  joinDot,
  type TasksSummary,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { ColorDotSize, Spacing } from "@/theme"

import {
  AGENDA_COLUMN_GAP,
  type AgendaColumns,
  countsLabel,
} from "./agenda-columns"
import { ColumnGlyph, ColumnLeading } from "./column-leading"

// The day's course colors drawn on the agenda's bar axis, at most this many.
const MAX_DAY_DOTS = 4

export type HomeComingUpProps = {
  nextDay: NextActiveDay | undefined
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
          columns={columns}
          locale={locale}
          displayZone={displayZone}
          uses24HourClock={uses24HourClock}
          onPress={() => onOpenDay(nextDay.day)}
        />
      )}
      <TasksRow
        key="tasks"
        columns={columns}
        locale={locale}
        displayZone={displayZone}
        onPress={onOpenTasks}
      />
    </ListSection>
  )
}

function nextDayLabels(
  t: TFunction,
  nextDay: NextActiveDay,
  locale: "fr" | "en",
  zone: string,
  uses24HourClock: boolean | null,
): { label: string; subtitle: string | undefined } {
  const counts = countsLabel(t, nextDay.counts)
  const { firstTimed, firstTimedStart, lastTimedEnd } = nextDay
  const label =
    counts === undefined
      ? t("home.comingUp.eventCount", { count: nextDay.events.length })
      : joinDot([
          counts,
          firstTimedStart === undefined || lastTimedEnd === undefined
            ? undefined
            : formatTimeRange(
                firstTimedStart,
                lastTimedEnd,
                locale,
                zone,
                uses24HourClock,
              ),
        ])
  const noTitle = t("calendar.event.noTitle")
  const lead = firstTimed ?? nextDay.events[0]
  const subtitle =
    lead === undefined
      ? undefined
      : firstTimed === undefined
        ? displayEventTitle(lead.title, noTitle)
        : t("home.comingUp.first", {
            title: displayEventTitle(firstTimed.title, noTitle),
          })
  return { label, subtitle }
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

function NextDayRow({
  nextDay,
  columns,
  locale,
  displayZone,
  uses24HourClock,
  onPress,
}: {
  nextDay: NextActiveDay
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  uses24HourClock: boolean | null
  onPress: () => void
}) {
  const { t } = useTranslation()
  const { label, subtitle } = nextDayLabels(
    t,
    nextDay,
    locale,
    displayZone,
    uses24HourClock,
  )
  const colors = dayColors(nextDay)
  return (
    <ListRow
      testID="home-next-day"
      // At accessibility sizes the day column gives way to the text, which
      // then names the day itself.
      label={
        columns.stacked
          ? joinDot([formatHomeDate(nextDay.day, locale, displayZone), label])
          : label
      }
      subtitle={subtitle}
      leading={
        columns.stacked
          ? undefined
          : {
              element: (
                <DayColumn
                  day={nextDay.day}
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
        label,
        subtitle,
      ])}
      hint={t("home.comingUp.dayHint")}
      trailing="chevron"
      onPress={onPress}
    />
  )
}

function tasksDetail(
  t: TFunction,
  summary: TasksSummary,
  locale: "fr" | "en",
  zone: string,
): string | undefined {
  const exam =
    summary.nextExam === undefined
      ? undefined
      : t("home.tasks.exam", {
          date: formatEventStartDay(summary.nextExam.event, locale, zone),
        })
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
  locale,
  displayZone,
  onPress,
}: {
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
  onPress: () => void
}) {
  const { t } = useTranslation()
  const { summary, ready } = useTasksHub()
  return (
    <ListRow
      testID="home-tasks"
      label={t("tasksHub.summary.title")}
      subtitle={
        ready ? tasksDetail(t, summary, locale, displayZone) : undefined
      }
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

function DayColumn({
  day,
  colors,
  columns,
  locale,
  displayZone,
}: {
  day: Date
  colors: readonly string[]
  columns: AgendaColumns
  locale: "fr" | "en"
  displayZone: string
}) {
  const { weekday, date } = formatHomeDayParts(day, locale, displayZone)
  return (
    <ColumnLeading columns={columns}>
      <View style={{ width: columns.timeWidth }}>
        <ThemedText type="label" numberOfLines={1}>
          {weekday}
        </ThemedText>
        <ThemedText type="footnote" tone="secondary" numberOfLines={1}>
          {date}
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
})
