import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  Button,
  EventSurface,
  EventSurfaceText,
  Icon,
  Separator,
  ThemedText,
  useEventSurfaceAppearance,
} from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  displayEventTitle,
  formatClockTime,
  formatHourStartLabel,
  formatTimeRange,
} from "@/features/calendar/data"
import {
  type ChecklistProgress,
  ChecklistProgressIndicator,
  type ChecklistProgressMap,
} from "@/features/event-checklists"
import {
  type AgendaFocus,
  buildHomeTimelineLayout,
  formatEventDuration,
  formatGapDuration,
  type HomeTimelineTile,
  type NextActiveDay,
  nextDayPreview,
  NEXT_DAY_PREVIEW_MAX,
} from "@/features/home/data"
import { homeEventOpenLabel } from "@/features/home/ui/event-accessibility"
import {
  IconSize,
  MinTouchTarget,
  Spacing,
  useIsAccessibilityTextSize,
  useTheme,
} from "@/theme"

import {
  type HomeEventCommands,
  HomeEventMenu,
  useHomeEventMenuTrigger,
} from "./home-event-menu"
import { nextDayLabels } from "./next-day-labels"

const HOUR_GUTTER_WIDTH = 44
const HOUR_GUTTER_GAP = Spacing.two
const GRID_LEFT_OFFSET = HOUR_GUTTER_WIDTH + HOUR_GUTTER_GAP
const NOW_CAP_SIZE = 8
const TILE_COLUMN_GAP = Spacing.one
const TILE_COMPACT_HEIGHT = 54
const MAX_FOCUS_DURATION_MINUTES = 60

function formatFocusDuration(minutes: number): string {
  if (minutes < MAX_FOCUS_DURATION_MINUTES) return `${minutes} min`
  return formatGapDuration(minutes)
}

function hourLabel(
  hour: number,
  locale: AppLocale,
  uses24HourClock: boolean | null,
): string {
  if (hour === 24) {
    return uses24HourClock === false
      ? formatHourStartLabel(0, locale, false)
      : "24:00"
  }
  return formatHourStartLabel(hour, locale, uses24HourClock)
}

export type HomeEventTileProps = {
  event: CalendarEvent
  exam: boolean
  progress: ChecklistProgress | undefined
  commands: HomeEventCommands
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
  /** True when rendered inside the proportional timeline grid at a fixed height. */
  inGrid?: boolean
  /** Tighter vertical padding for short grid tiles. */
  compact?: boolean
  /** True for finished earlier events to soften them slightly. */
  past?: boolean
  /** Optional explicit duration override (omitted for all-day events). */
  showDuration?: boolean
}

function HomeEventTileBody({
  eventId,
  title,
  duration,
  location,
  exam,
  progress,
}: {
  eventId: string
  title: string
  duration: string | undefined
  location: string | undefined
  exam: boolean
  progress: ChecklistProgress | undefined
}) {
  const appearance = useEventSurfaceAppearance()
  const hasChecklist = progress !== undefined && progress.total > 0

  return (
    <>
      <View style={styles.tileTopRow}>
        <View style={styles.tileTitleWrap}>
          {exam && appearance !== undefined ? (
            <Icon
              ios="graduationcap.fill"
              android="school"
              size={IconSize.small}
              color={appearance.foreground}
              scaling="fixed"
              testID={`home-event-exam-icon-${eventId}`}
            />
          ) : null}
          <EventSurfaceText
            type="headline"
            numberOfLines={1}
            style={styles.tileTitle}
          >
            {title}
          </EventSurfaceText>
        </View>
        {duration !== undefined && appearance !== undefined ? (
          <ThemedText
            accessible={false}
            type="caption"
            numberOfLines={1}
            style={[
              styles.tileDuration,
              { color: appearance.secondaryForeground },
            ]}
          >
            {duration}
          </ThemedText>
        ) : null}
      </View>
      {location !== undefined || hasChecklist ? (
        <View style={styles.tileBottomRow}>
          {location !== undefined && appearance !== undefined ? (
            <ThemedText
              accessible={false}
              type="footnote"
              numberOfLines={1}
              style={[
                styles.tileLocation,
                { color: appearance.secondaryForeground },
              ]}
            >
              {location}
            </ThemedText>
          ) : (
            <View style={styles.spacer} />
          )}
          {hasChecklist ? (
            <ChecklistProgressIndicator progress={progress} variant="compact" />
          ) : null}
        </View>
      ) : null}
    </>
  )
}

/**
 * One coherent Event representation across Home, built directly on the shared
 * EventSurface design-system primitive (OKLCH tint + border, zero left stripe,
 * zero progress bar). Exam events show a graduation-cap icon next to the title.
 */
export function HomeEventTile({
  event,
  exam,
  progress,
  commands,
  locale,
  displayZone,
  uses24HourClock,
  inGrid = false,
  compact = false,
  past = false,
  showDuration = true,
}: HomeEventTileProps) {
  const { t } = useTranslation()
  const { menuRef, onLongPress } = useHomeEventMenuTrigger()

  const title = displayEventTitle(event.title, t("calendar.event.noTitle"))
  const timeText = event.allDay
    ? t("home.agenda.allDay")
    : formatTimeRange(
        event.startsAt,
        event.endsAt,
        locale,
        displayZone,
        uses24HourClock,
      )
  const duration =
    showDuration && !event.allDay
      ? formatEventDuration(event.startsAt, event.endsAt)
      : undefined
  const location =
    event.location !== undefined && event.location.length > 0
      ? event.location
      : undefined

  const openLabel = homeEventOpenLabel(t, event, timeText, progress)
  const a11yLabel = exam ? `${t("home.agenda.exam")}, ${openLabel}` : openLabel

  return (
    <HomeEventMenu
      event={event}
      commands={commands}
      menuRef={menuRef}
      style={inGrid ? styles.tileFill : undefined}
    >
      <EventSurface
        testID={`home-event-${event.id}`}
        eventColor={event.color}
        accessibilityLabel={a11yLabel}
        accessibilityHint={t("home.event.hint.details")}
        onPress={() => commands.open(event)}
        onLongPress={onLongPress}
        density={compact ? "compact" : "list"}
        stripe={false}
        dimmed={past}
        style={inGrid ? styles.tileFill : undefined}
      >
        <HomeEventTileBody
          eventId={event.id}
          title={title}
          duration={duration}
          location={location}
          exam={exam}
          progress={progress}
        />
      </EventSurface>
    </HomeEventMenu>
  )
}

export type HomeAllDayStripProps = {
  events: readonly CalendarEvent[]
  examIds: ReadonlySet<string>
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
}

/** Compact all-day event strip inside the top calendar surface. */
export function HomeAllDayStrip({
  events,
  examIds,
  checklistProgress,
  commands,
  locale,
  displayZone,
  uses24HourClock,
}: HomeAllDayStripProps) {
  const { t } = useTranslation()
  if (events.length === 0) return null
  return (
    <View testID="home-all-day" style={styles.allDayStrip}>
      {events.map((event) => (
        <View key={event.id} style={styles.slotRow}>
          <ThemedText
            type="caption"
            tone="secondary"
            numberOfLines={1}
            style={styles.slotTime}
          >
            {t("home.agenda.allDay")}
          </ThemedText>
          <View style={styles.slotTile}>
            <HomeEventTile
              event={event}
              exam={examIds.has(event.id)}
              progress={checklistProgress.get(event.id)}
              commands={commands}
              locale={locale}
              displayZone={displayZone}
              uses24HourClock={uses24HourClock}
              showDuration={false}
            />
          </View>
        </View>
      ))}
    </View>
  )
}

export type HomeRestOfTodayProps = {
  remaining: readonly CalendarEvent[]
  finished: readonly CalendarEvent[]
  focus: AgendaFocus | undefined
  examIds: ReadonlySet<string>
  now: Date
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
  onOpenToday: () => void
}

/**
 * The real-calendar "Rest of today" preview anchored inside Home's open top
 * surface: proportional hourly slice, crisp live current-time rule, unified
 * Calendar event tiles, inline earlier-classes toggle, and Open calendar link.
 */
export function HomeRestOfToday({
  remaining,
  finished,
  focus,
  examIds,
  now,
  checklistProgress,
  commands,
  locale,
  displayZone,
  uses24HourClock,
  onOpenToday,
}: HomeRestOfTodayProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const accessibilityTextSize = useIsAccessibilityTextSize()
  const [showEarlier, setShowEarlier] = useState(false)
  const [gridWidth, setGridWidth] = useState(0)

  const layout = buildHomeTimelineLayout(remaining, now, displayZone)
  if (layout === undefined) return null

  const heading =
    finished.length > 0
      ? t("home.calendarPreview.restOfToday")
      : t("home.today.title")
  const focusNote =
    focus === undefined
      ? undefined
      : focus.kind === "live"
        ? t("home.focus.now", {
            duration: formatFocusDuration(focus.minutesLeft),
          })
        : t("home.focus.next", {
            duration: formatFocusDuration(focus.minutesUntil),
          })

  const tilesTrackWidth = Math.max(0, gridWidth - GRID_LEFT_OFFSET)

  return (
    <View testID="home-calendar-preview" style={styles.previewWrap}>
      <View style={styles.previewHeader}>
        <ThemedText
          accessibilityRole="header"
          testID="home-calendar-preview-title"
          type="headline"
          style={styles.previewTitle}
        >
          {heading}
        </ThemedText>
        {focusNote === undefined ? null : (
          <ThemedText
            testID="home-focus-note"
            type="footnote"
            tone="secondary"
            style={styles.tabular}
          >
            {focusNote}
          </ThemedText>
        )}
      </View>

      {accessibilityTextSize ? (
        <View style={styles.slotList}>
          {remaining.map((event) => (
            <EventSlotRow
              key={event.id}
              event={event}
              exam={examIds.has(event.id)}
              progress={checklistProgress.get(event.id)}
              commands={commands}
              locale={locale}
              displayZone={displayZone}
              uses24HourClock={uses24HourClock}
            />
          ))}
        </View>
      ) : (
        <View
          testID="home-timeline-grid"
          onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}
          style={[styles.timelineCanvas, { height: layout.height }]}
        >
          {layout.hours.map((hour, index) => (
            <View
              key={hour}
              pointerEvents="none"
              style={[
                styles.hourRow,
                {
                  top:
                    index *
                    (layout.height / Math.max(1, layout.hours.length - 1)),
                },
              ]}
            >
              <ThemedText
                type="captionSmall"
                numberOfLines={1}
                style={[styles.hourLabel, { color: theme.calendarWeekday }]}
              >
                {hourLabel(hour, locale, uses24HourClock)}
              </ThemedText>
              <View style={styles.hourRuleWrap}>
                <Separator />
              </View>
            </View>
          ))}

          {layout.tiles.map((tile) => (
            <PositionedTimelineTile
              key={tile.event.id}
              tile={tile}
              trackWidth={tilesTrackWidth}
              exam={examIds.has(tile.event.id)}
              progress={checklistProgress.get(tile.event.id)}
              commands={commands}
              locale={locale}
              displayZone={displayZone}
              uses24HourClock={uses24HourClock}
            />
          ))}

          {layout.nowTop === undefined ? null : (
            <View
              testID="home-timeline-now"
              pointerEvents="none"
              style={[styles.nowRuleWrap, { top: layout.nowTop }]}
            >
              <View
                style={[styles.nowCap, { backgroundColor: theme.primary }]}
              />
              <View
                style={[styles.nowLine, { backgroundColor: theme.primary }]}
              />
            </View>
          )}
        </View>
      )}

      <View style={styles.footerDivider}>
        <Separator />
      </View>
      <View style={styles.previewFooter}>
        <View style={styles.footerLeft}>
          {finished.length > 0 ? (
            <Button
              variant="text"
              size="small"
              testID="home-earlier"
              label={
                showEarlier
                  ? t("home.later.hideMore")
                  : t("home.agenda.earlier", { count: finished.length })
              }
              accessibilityLabel={t("home.agenda.earlierLabel", {
                count: finished.length,
              })}
              onPress={() => setShowEarlier((shown) => !shown)}
            />
          ) : layout.hiddenLaterCount > 0 ? (
            <ThemedText
              testID="home-timeline-more"
              type="footnote"
              tone="secondary"
            >
              {t("home.comingUp.more", { count: layout.hiddenLaterCount })}
            </ThemedText>
          ) : remaining.length === 1 ? (
            <ThemedText type="footnote" tone="secondary">
              {t("home.calendarPreview.nothingElseToday")}
            </ThemedText>
          ) : null}
        </View>
        <Button
          variant="text"
          size="small"
          accessibilityRole="link"
          testID="home-open-calendar"
          label={`${t("home.calendarPreview.openCalendar")} ›`}
          accessibilityLabel={t("home.later.fullDayLabel")}
          accessibilityHint={t("home.comingUp.dayHint")}
          onPress={onOpenToday}
        />
      </View>

      {showEarlier && finished.length > 0 ? (
        <View testID="home-earlier-list" style={styles.earlierList}>
          {finished.map((event) => (
            <EventSlotRow
              key={event.id}
              event={event}
              exam={examIds.has(event.id)}
              progress={checklistProgress.get(event.id)}
              commands={commands}
              locale={locale}
              displayZone={displayZone}
              uses24HourClock={uses24HourClock}
              past
            />
          ))}
        </View>
      ) : null}
    </View>
  )
}

function PositionedTimelineTile({
  tile,
  trackWidth,
  exam,
  progress,
  commands,
  locale,
  displayZone,
  uses24HourClock,
}: {
  tile: HomeTimelineTile
  trackWidth: number
  exam: boolean
  progress: ChecklistProgress | undefined
  commands: HomeEventCommands
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
}) {
  const columnWidth =
    trackWidth > 0
      ? (trackWidth - TILE_COLUMN_GAP * (tile.columnCount - 1)) /
        tile.columnCount
      : undefined
  const left =
    columnWidth === undefined
      ? GRID_LEFT_OFFSET
      : GRID_LEFT_OFFSET + tile.column * (columnWidth + TILE_COLUMN_GAP)
  const positionStyle =
    columnWidth === undefined
      ? { top: tile.top, height: tile.height, left: GRID_LEFT_OFFSET, right: 0 }
      : {
          top: tile.top,
          height: tile.height,
          left,
          width: columnWidth,
        }
  return (
    <View style={[styles.positionedTile, positionStyle]}>
      <HomeEventTile
        event={tile.event}
        exam={exam}
        progress={progress}
        commands={commands}
        locale={locale}
        displayZone={displayZone}
        uses24HourClock={uses24HourClock}
        inGrid
        compact={tile.height < TILE_COMPACT_HEIGHT}
      />
    </View>
  )
}

function EventSlotRow({
  event,
  exam,
  progress,
  commands,
  locale,
  displayZone,
  uses24HourClock,
  past = false,
}: {
  event: CalendarEvent
  exam: boolean
  progress: ChecklistProgress | undefined
  commands: HomeEventCommands
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
  past?: boolean
}) {
  const { t } = useTranslation()
  const startLabel = event.allDay
    ? t("home.agenda.allDay")
    : formatClockTime(event.startsAt, locale, displayZone, uses24HourClock)
  return (
    <View style={styles.slotRow}>
      <ThemedText
        type="caption"
        tone="secondary"
        numberOfLines={1}
        style={[styles.slotTime, styles.tabular]}
      >
        {startLabel}
      </ThemedText>
      <View style={styles.slotTile}>
        <HomeEventTile
          event={event}
          exam={exam}
          progress={progress}
          commands={commands}
          locale={locale}
          displayZone={displayZone}
          uses24HourClock={uses24HourClock}
          past={past}
        />
      </View>
    </View>
  )
}

export type HomeEveningScheduleProps = {
  remainingPersonal: readonly CalendarEvent[]
  nextDay: NextActiveDay | undefined
  finished: readonly CalendarEvent[]
  holidayMessage: string
  updatedText: string | undefined
  examIds: ReadonlySet<string>
  now: Date
  checklistProgress: ChecklistProgressMap
  commands: HomeEventCommands
  locale: AppLocale
  displayZone: string
  uses24HourClock: boolean | null
  onOpenDay: (day: Date) => void
}

/**
 * When today's academic classes are done (evening, weekend, or free day), the
 * top calendar surface shows any remaining evening personal events labeled
 * "Still today", followed by the next active school day using the exact same
 * unified Event tile grammar.
 */
export function HomeEveningSchedule({
  remainingPersonal,
  nextDay,
  finished,
  holidayMessage,
  updatedText,
  examIds,
  now,
  checklistProgress,
  commands,
  locale,
  displayZone,
  uses24HourClock,
  onOpenDay,
}: HomeEveningScheduleProps) {
  const { t } = useTranslation()
  const [showEarlier, setShowEarlier] = useState(false)

  const preview =
    nextDay === undefined
      ? undefined
      : nextDayPreview(nextDay, displayZone, NEXT_DAY_PREVIEW_MAX)
  const labels =
    nextDay === undefined
      ? undefined
      : nextDayLabels(t, nextDay, now, locale, displayZone, uses24HourClock)

  return (
    <View testID="home-evening-schedule" style={styles.previewWrap}>
      {remainingPersonal.length > 0 ? (
        <View testID="home-still-today" style={styles.eveningBlock}>
          <View style={styles.previewHeader}>
            <ThemedText
              accessibilityRole="header"
              testID="home-still-today-title"
              type="headline"
            >
              {t("home.stage.stillToday")}
            </ThemedText>
          </View>
          <View style={styles.slotList}>
            {remainingPersonal.map((event) => (
              <EventSlotRow
                key={event.id}
                event={event}
                exam={examIds.has(event.id)}
                progress={checklistProgress.get(event.id)}
                commands={commands}
                locale={locale}
                displayZone={displayZone}
                uses24HourClock={uses24HourClock}
              />
            ))}
          </View>
        </View>
      ) : null}

      {nextDay !== undefined &&
      preview !== undefined &&
      labels !== undefined ? (
        <View testID="home-next-day-preview" style={styles.eveningBlock}>
          <View style={styles.previewHeader}>
            <ThemedText
              accessibilityRole="header"
              testID="home-next-day-title"
              type="headline"
              style={styles.previewTitle}
            >
              {labels.title}
            </ThemedText>
            <Button
              variant="text"
              size="small"
              accessibilityRole="link"
              testID="home-next-day-open"
              label={`${t("home.calendarPreview.openCalendar")} ›`}
              accessibilityLabel={t("home.nextDay.openLabel", {
                day: labels.dayName,
              })}
              accessibilityHint={t("home.comingUp.dayHint")}
              onPress={() => onOpenDay(nextDay.day)}
            />
          </View>
          <View style={styles.slotList}>
            {[...preview.allDay, ...preview.timed].map((event) => (
              <EventSlotRow
                key={event.id}
                event={event}
                exam={examIds.has(event.id)}
                progress={checklistProgress.get(event.id)}
                commands={commands}
                locale={locale}
                displayZone={displayZone}
                uses24HourClock={uses24HourClock}
              />
            ))}
          </View>
          {preview.hidden > 0 ? (
            <>
              <View style={styles.footerDivider}>
                <Separator />
              </View>
              <View style={styles.previewFooter}>
                <ThemedText type="footnote" tone="secondary">
                  {t("home.comingUp.more", { count: preview.hidden })}
                </ThemedText>
              </View>
            </>
          ) : null}
        </View>
      ) : (
        <View testID="home-holiday-empty" style={styles.holidayWrap}>
          <ThemedText type="headline">{holidayMessage}</ThemedText>
          {updatedText === undefined ? null : (
            <ThemedText testID="home-updated" type="footnote" tone="secondary">
              {updatedText}
            </ThemedText>
          )}
        </View>
      )}

      {finished.length > 0 ? (
        <>
          <View style={styles.footerDivider}>
            <Separator />
          </View>
          <View style={styles.previewFooter}>
            <Button
              variant="text"
              size="small"
              testID="home-earlier"
              label={
                showEarlier
                  ? t("home.later.hideMore")
                  : t("home.agenda.earlier", { count: finished.length })
              }
              accessibilityLabel={t("home.agenda.earlierLabel", {
                count: finished.length,
              })}
              onPress={() => setShowEarlier((shown) => !shown)}
            />
          </View>
        </>
      ) : null}

      {showEarlier && finished.length > 0 ? (
        <View testID="home-earlier-list" style={styles.earlierList}>
          {finished.map((event) => (
            <EventSlotRow
              key={event.id}
              event={event}
              exam={examIds.has(event.id)}
              progress={checklistProgress.get(event.id)}
              commands={commands}
              locale={locale}
              displayZone={displayZone}
              uses24HourClock={uses24HourClock}
              past
            />
          ))}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  previewWrap: {
    marginTop: Spacing.three,
  },
  previewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  previewTitle: { flex: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
  timelineCanvas: {
    position: "relative",
    marginTop: Spacing.one,
    marginBottom: Spacing.one,
  },
  hourRow: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: HOUR_GUTTER_GAP,
    marginTop: -Spacing.two,
  },
  hourLabel: {
    width: HOUR_GUTTER_WIDTH,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  hourRuleWrap: { flex: 1 },
  nowRuleWrap: {
    position: "absolute",
    left: GRID_LEFT_OFFSET - NOW_CAP_SIZE / 2,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    marginTop: -NOW_CAP_SIZE / 2,
    zIndex: 5,
  },
  nowCap: {
    width: NOW_CAP_SIZE,
    height: NOW_CAP_SIZE,
    borderRadius: NOW_CAP_SIZE / 2,
  },
  nowLine: {
    flex: 1,
    height: 1.5,
  },
  positionedTile: {
    position: "absolute",
    zIndex: 2,
    paddingVertical: Spacing.half / 2,
  },
  tileFill: { flex: 1 },
  tileTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  tileTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    flex: 1,
    minWidth: 0,
  },
  tileTitle: { flexShrink: 1 },
  tileDuration: {
    fontVariant: ["tabular-nums"],
    flexShrink: 0,
  },
  tileBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  tileLocation: { flex: 1 },
  spacer: { flex: 1 },
  footerDivider: {
    marginTop: Spacing.twoHalf,
  },
  previewFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingTop: Spacing.one,
    minHeight: MinTouchTarget,
  },
  footerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  allDayStrip: {
    marginTop: Spacing.two,
    gap: Spacing.one,
  },
  slotList: {
    gap: Spacing.two,
  },
  slotRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: HOUR_GUTTER_GAP,
  },
  slotTime: {
    width: HOUR_GUTTER_WIDTH,
    textAlign: "right",
    paddingTop: Spacing.two,
  },
  slotTile: { flex: 1 },
  earlierList: {
    marginTop: Spacing.two,
    gap: Spacing.two,
  },
  eveningBlock: {
    marginBottom: Spacing.two,
  },
  holidayWrap: {
    paddingVertical: Spacing.three,
    gap: Spacing.one,
  },
})
