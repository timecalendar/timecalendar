import { type ReactElement, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import {
  Platform,
  type RefreshControlProps,
  SectionList,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import { Button, EventSurface, EventSurfaceText, ThemedText } from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  displayEventTitle,
  formatDayHeaderParts,
  formatMonthYear,
  formatTimeRange,
  groupEventsByDay,
} from "@/features/calendar/data"
import {
  type ChecklistProgress,
  ChecklistProgressIndicator,
  checklistProgressLabel,
  type ChecklistProgressMap,
} from "@/features/event-checklists"
import { Layout, Radii, Spacing, useTheme } from "@/theme"

// The agenda / planning view (presentational, 70% floor): a React Native core
// SectionList (zero new dep — D4) of day-grouped events as a designed brand surface
// (R-3). The pane owns the read window + the resolved locale; this maps events →
// day sections via the pure groupEventsByDay seam (multi-day events appear on
// every covered day), formats headers/times via the pure date-fns formatter, and
// opens scrolled to the focus day. The screen-provided onPressEvent routes synced
// events to the read-only details screen and personal events to their edit form.

interface AgendaSection {
  key: string
  day: Date
  isToday: boolean
  /** Set on the first section and wherever the month changes. */
  monthLabel: string | undefined
  data: CalendarEvent[]
}

const MAX_SCROLL_RETRIES = 4

function scrollToSection(
  list: SectionList<CalendarEvent, AgendaSection> | null,
  sectionIndex: number,
) {
  if (sectionIndex < 0) return
  list?.scrollToLocation({ sectionIndex, itemIndex: 0, animated: false })
}

/** A row key unique across sources (a synced and a personal uid may collide). */
export function agendaRowKey(event: CalendarEvent): string {
  return `${event.identity.source}:${event.identity.uid}`
}

export function AgendaList({
  events,
  window,
  focusKey,
  todayKey,
  now,
  laneStyle,
  checklistProgress,
  locale,
  displayZone,
  refreshControl,
  onPressEvent,
  onShowEarlier,
  onShowLater,
}: {
  events: CalendarEvent[]
  window: { fromDay: string; toDay: string }
  /** The civil day the list scrolls to when it first has sections. */
  focusKey: string
  todayKey: string
  /** The screen's clock: the "up next" marker moves as events end. */
  now: Date
  /** The adaptive lane, applied inside the scroll content so wide gutters still scroll. */
  laneStyle?: StyleProp<ViewStyle>
  checklistProgress: ChecklistProgressMap
  locale: AppLocale
  displayZone: string
  refreshControl?: ReactElement<RefreshControlProps>
  onPressEvent: (event: CalendarEvent) => void
  onShowEarlier: () => void
  onShowLater: () => void
}) {
  const { t } = useTranslation()
  const listRef = useRef<SectionList<CalendarEvent, AgendaSection>>(null)
  const scrolled = useRef(false)
  const scrollRetries = useRef(0)

  // Plain derivations: the React Compiler memoizes them (no manual useMemo).
  const buckets = groupEventsByDay(events, displayZone, window)
  const sections = buckets.map((bucket, index): AgendaSection => {
    const monthLabel =
      bucket.key.slice(0, 7) === buckets[index - 1]?.key.slice(0, 7)
        ? undefined
        : formatMonthYear(bucket.day, locale, displayZone)
    return {
      key: bucket.key,
      day: bucket.day,
      isToday: bucket.key === todayKey,
      monthLabel,
      data: bucket.events,
    }
  })

  // The first section on or after the focus day (else the last one).
  const focusSection = sections.findIndex((section) => section.key >= focusKey)
  const targetSection = focusSection === -1 ? sections.length - 1 : focusSection

  // Opens on the focus day (today, or the day the user navigated to) once the
  // first sections arrive, not on the week-old days above it. Only once: later
  // reads and "Show earlier days" must not yank the user back.
  useEffect(() => {
    if (scrolled.current || targetSection <= 0) return
    const frame = requestAnimationFrame(() => {
      scrolled.current = true
      scrollToSection(listRef.current, targetSection)
    })
    return () => cancelAnimationFrame(frame)
  }, [targetSection])

  // The "next upcoming" event — the first (chronologically) ending after now. Its
  // tile carries the now/upcoming indicator. Read from the sorted groups so it
  // is stable with the rendered order.
  const upcoming = sections
    .flatMap((section) => section.data)
    .find((event) => event.endsAt.getTime() > now.getTime())
  const upcomingKey =
    upcoming === undefined ? undefined : agendaRowKey(upcoming)

  return (
    <SectionList
      ref={listRef}
      testID="agenda-section-list"
      sections={sections}
      keyExtractor={agendaRowKey}
      // iOS: clears the translucent tab bar at the bottom. The list starts
      // below any status banner, so no top inset is added.
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[
        laneStyle,
        styles.content,
        Platform.OS === "android" && styles.fabClearance,
      ]}
      stickySectionHeadersEnabled
      // Only preserve scroll position once sections exist. VirtualizedList
      // adds +1 for ListHeaderComponent ("Show earlier days"), so keeping MVCP
      // enabled on an empty list sets minIndexForVisible=1 on RCTScrollView,
      // anchoring onto the "Show more days" footer and scrolling newly added
      // events off the top of the viewport on iOS.
      maintainVisibleContentPosition={
        sections.length > 0 ? { minIndexForVisible: 0 } : undefined
      }
      refreshControl={refreshControl}
      onScrollToIndexFailed={(info) => {
        if (scrollRetries.current >= MAX_SCROLL_RETRIES) return
        scrollRetries.current += 1
        listRef.current?.getScrollResponder()?.scrollTo({
          y: info.averageItemLength * info.index,
          animated: false,
        })
        // Bounded by MAX_SCROLL_RETRIES: one retry per failed measurement.
        requestAnimationFrame(() =>
          scrollToSection(listRef.current, targetSection),
        )
      }}
      ListHeaderComponent={
        <Button
          variant="text"
          size="small"
          label={t("calendar.agenda.showEarlier")}
          testID="agenda-show-earlier"
          onPress={onShowEarlier}
        />
      }
      ListFooterComponent={
        <Button
          variant="text"
          size="small"
          label={t("calendar.agenda.showLater")}
          testID="agenda-show-later"
          onPress={onShowLater}
        />
      }
      renderSectionHeader={({ section }) => (
        <DayHeader
          day={section.day}
          dayKey={section.key}
          isToday={section.isToday}
          monthLabel={section.monthLabel}
          locale={locale}
          zone={displayZone}
        />
      )}
      renderItem={({ item }) => (
        <EventTile
          event={item}
          progress={checklistProgress.get(item.id)}
          locale={locale}
          zone={displayZone}
          upcoming={agendaRowKey(item) === upcomingKey}
          onPress={() => onPressEvent(item)}
        />
      )}
    />
  )
}

function DayHeader({
  day,
  dayKey,
  isToday,
  monthLabel,
  locale,
  zone,
}: {
  day: Date
  dayKey: string
  isToday: boolean
  monthLabel: string | undefined
  locale: AppLocale
  zone: string
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { weekday, dayOfMonth } = formatDayHeaderParts(day, locale, zone)
  const dayLabel = `${weekday} ${dayOfMonth}`
  return (
    <View
      testID={`agenda-day-${dayKey}`}
      style={[styles.dayHeader, { backgroundColor: theme.background }]}
    >
      {monthLabel !== undefined && (
        <ThemedText
          type="subtitle"
          testID={`agenda-month-${dayKey.slice(0, 7)}`}
          style={styles.monthLabel}
        >
          {monthLabel}
        </ThemedText>
      )}
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={
          isToday ? `${t("calendar.today")}, ${dayLabel}` : dayLabel
        }
        style={styles.dayRow}
      >
        <ThemedText
          type="smallBold"
          themeColor={isToday ? "primary" : "textSecondary"}
        >
          {weekday}
        </ThemedText>
        <ThemedText
          type="subtitle"
          accessibilityRole="none"
          themeColor={isToday ? "primary" : "text"}
        >
          {dayOfMonth}
        </ThemedText>
        {isToday && (
          <ThemedText
            type="smallBold"
            themeColor="actionText"
            testID="agenda-today-marker"
          >
            {t("calendar.today")}
          </ThemedText>
        )}
      </View>
    </View>
  )
}

function EventTile({
  event,
  progress,
  locale,
  zone,
  upcoming,
  onPress,
}: {
  event: CalendarEvent
  progress: ChecklistProgress | undefined
  locale: AppLocale
  zone: string
  upcoming: boolean
  onPress: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  // An all-day event shows an "all day" label, not a "02:00 – 02:00" time range
  // (an all-day event is stored as UTC midnight — its local time is meaningless).
  const time = event.allDay
    ? t("calendar.allDay")
    : formatTimeRange(event.startsAt, event.endsAt, locale, zone)
  const location = event.location ?? ""
  const title = displayEventTitle(event.title, t("calendar.event.noTitle"))

  const progressLabel = checklistProgressLabel(t, progress)
  const label =
    progressLabel === undefined
      ? t("calendar.agenda.event.openLabel", {
          title,
          time,
          location,
        })
      : t("calendar.agenda.event.openLabelWithProgress", {
          title,
          time,
          location,
          progress: progressLabel,
        })

  return (
    <View style={styles.row}>
      <View
        accessibilityLabel={
          upcoming ? t("calendar.agenda.nowLabel") : undefined
        }
        accessibilityRole={upcoming ? "text" : undefined}
        style={[
          styles.indicatorColumn,
          upcoming && { backgroundColor: theme.primary },
        ]}
      />
      <EventSurface
        eventColor={event.color}
        testID={
          progress === undefined
            ? `agenda-event-${event.id}`
            : `agenda-event-${event.id}-progress-${progress.completed}-${progress.total}`
        }
        accessibilityLabel={label}
        onPress={onPress}
        style={styles.tile}
      >
        <EventSurfaceText type="label" numberOfLines={2}>
          {title}
        </EventSurfaceText>
        <EventSurfaceText type="callout" numberOfLines={2}>
          {time}
        </EventSurfaceText>
        {location.length > 0 && (
          <EventSurfaceText type="callout" numberOfLines={1}>
            {location}
          </EventSurfaceText>
        )}
        <ChecklistProgressIndicator progress={progress} />
      </EventSurface>
    </View>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  fabClearance: { paddingBottom: Layout.fabClearance },
  dayHeader: { paddingVertical: Spacing.one },
  monthLabel: { paddingTop: Spacing.two, paddingBottom: Spacing.one },
  dayRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: Spacing.two,
  },
  indicatorColumn: {
    width: Spacing.half,
    borderRadius: Radii.pill,
  },
  tile: { flex: 1 },
})
