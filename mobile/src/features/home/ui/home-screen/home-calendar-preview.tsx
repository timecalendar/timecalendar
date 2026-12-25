import { formatInTimeZone } from "date-fns-tz"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import {
  EventSurface,
  EventSurfaceText,
  Icon,
  type MaterialGlyph,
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
  HOME_TIMELINE_PX_PER_HOUR,
  type HomeTimelineTile,
  type NextActiveDay,
  nextDayPreview,
  NEXT_DAY_PREVIEW_MAX,
} from "@/features/home/data"
import { homeEventOpenLabel } from "@/features/home/ui/event-accessibility"
import {
  IconSize,
  Spacing,
  StateOpacity,
  useIsAccessibilityTextSize,
  useTheme,
} from "@/theme"

import {
  type HomeEventCommands,
  HomeEventMenu,
  useHomeEventMenuTrigger,
} from "./home-event-menu"
import { nextDayLabels } from "./next-day-labels"

const HOUR_GUTTER_WIDTH_24H = 44
const HOUR_GUTTER_WIDTH_12H = 56
const HOUR_GUTTER_GAP = Spacing.two
const HOUR_LABEL_HEIGHT = 16
const HOUR_LABEL_HALF = HOUR_LABEL_HEIGHT / 2
const NOW_CAP_SIZE = 8
const TILE_COLUMN_GAP = Spacing.one
const MAX_FOCUS_DURATION_MINUTES = 60
const LINK_HIT_SLOP = {
  top: Spacing.twoHalf,
  bottom: Spacing.twoHalf,
  left: Spacing.two,
  right: Spacing.two,
}

function gutterWidthFor(uses24HourClock: boolean | null): number {
  return uses24HourClock === false
    ? HOUR_GUTTER_WIDTH_12H
    : HOUR_GUTTER_WIDTH_24H
}

function formatSlotStartTime(
  date: Date,
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
): string {
  if (uses24HourClock === false) {
    const minutes = Number(formatInTimeZone(date, zone, "m"))
    if (minutes === 0) {
      const hour = Number(formatInTimeZone(date, zone, "H"))
      return formatHourStartLabel(hour, locale, false)
    }
  }
  return formatClockTime(date, locale, zone, uses24HourClock)
}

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
  /** Explicit tile height in pt when rendered inside the proportional timeline grid. */
  tileHeight?: number | undefined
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
            type="label"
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
  tileHeight,
  compact = false,
  past = false,
  showDuration = true,
}: HomeEventTileProps) {
  const { t } = useTranslation()
  const { menuRef, androidMenuMounted, onLongPress } = useHomeEventMenuTrigger()
  const inGrid = tileHeight !== undefined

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
      androidMenuMounted={androidMenuMounted}
      style={inGrid ? styles.tileFill : undefined}
    >
      <EventSurface
        testID={`home-event-${event.id}`}
        eventColor={event.color}
        accessibilityLabel={a11yLabel}
        accessibilityHint={t("home.event.hint.details")}
        onPress={() => commands.open(event)}
        onLongPress={onLongPress}
        align={inGrid ? "top" : "center"}
        density={inGrid || compact ? "compact" : "list"}
        stripe={false}
        dimmed={past}
        style={tileHeight === undefined ? undefined : { height: tileHeight }}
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
  const theme = useTheme()
  if (events.length === 0) return null
  const gutterWidth = gutterWidthFor(uses24HourClock)
  return (
    <View testID="home-all-day" style={styles.allDayStrip}>
      {events.map((event) => (
        <SlotRow
          key={event.id}
          time={t("home.agenda.allDay")}
          timeColor={theme.textSecondary}
          gutterWidth={gutterWidth}
        >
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
        </SlotRow>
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
  laneStyle?: StyleProp<ViewStyle>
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
  laneStyle,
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

  const gutterWidth = gutterWidthFor(uses24HourClock)
  const gridLeftOffset = gutterWidth + HOUR_GUTTER_GAP
  const tilesTrackWidth = Math.max(0, gridWidth - gridLeftOffset)

  return (
    <View testID="home-calendar-preview" style={styles.previewWrap}>
      <View style={laneStyle}>
        <View style={styles.previewHeader}>
          <ThemedText
            accessibilityRole="header"
            testID="home-calendar-preview-title"
            type="label"
            tone="secondary"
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
          <View style={styles.timelineFrame}>
            <View
              testID="home-timeline-grid"
              onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}
              style={[styles.timelineCanvas, { height: layout.height }]}
            >
              {layout.hours.map((hour, index) => {
                const y = index * HOME_TIMELINE_PX_PER_HOUR
                return (
                  <View
                    key={hour}
                    pointerEvents="none"
                    style={styles.hourLayer}
                  >
                    <View
                      style={[
                        styles.hourLabelBox,
                        { top: y - HOUR_LABEL_HALF, width: gutterWidth },
                      ]}
                    >
                      <ThemedText
                        type="captionSmall"
                        numberOfLines={1}
                        style={[
                          styles.hourLabel,
                          { color: theme.calendarWeekday },
                        ]}
                      >
                        {hourLabel(hour, locale, uses24HourClock)}
                      </ThemedText>
                    </View>
                    <View
                      style={[
                        styles.hourRuleBox,
                        { top: y, left: gridLeftOffset },
                      ]}
                    >
                      <Separator color={theme.calendarGridLine} />
                    </View>
                  </View>
                )
              })}

              {layout.tiles.map((tile) => (
                <PositionedTimelineTile
                  key={tile.event.id}
                  tile={tile}
                  gridLeftOffset={gridLeftOffset}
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
                  style={[
                    styles.nowRuleWrap,
                    {
                      top: layout.nowTop,
                      left: gridLeftOffset - NOW_CAP_SIZE / 2,
                    },
                  ]}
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
          </View>
        )}
      </View>

      <View style={styles.footerBar}>
        <Separator color={theme.calendarGridLine} />
        <View style={[laneStyle, styles.previewFooter]}>
          <View style={styles.footerLeft}>
            {finished.length > 0 ? (
              <FooterInlineAction
                testID="home-earlier"
                label={
                  showEarlier
                    ? t("home.later.hideMore")
                    : t("home.agenda.earlier", { count: finished.length })
                }
                accessibilityLabel={t("home.agenda.earlierLabel", {
                  count: finished.length,
                })}
                expanded={showEarlier}
                trailingIcon={
                  showEarlier
                    ? { ios: "chevron.up", android: "expand_less" }
                    : { ios: "chevron.down", android: "expand_more" }
                }
                tone="secondary"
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
          <FooterInlineAction
            testID="home-open-calendar"
            accessibilityRole="link"
            label={`${t("home.calendarPreview.openCalendar")} ›`}
            accessibilityLabel={t("home.later.fullDayLabel")}
            accessibilityHint={t("home.comingUp.dayHint")}
            tone="action"
            onPress={onOpenToday}
          />
        </View>
      </View>

      {showEarlier && finished.length > 0 ? (
        <View
          testID="home-earlier-list"
          style={[laneStyle, styles.earlierList]}
        >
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
  gridLeftOffset,
  trackWidth,
  exam,
  progress,
  commands,
  locale,
  displayZone,
  uses24HourClock,
}: {
  tile: HomeTimelineTile
  gridLeftOffset: number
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
      ? gridLeftOffset
      : gridLeftOffset + tile.column * (columnWidth + TILE_COLUMN_GAP)
  const positionStyle =
    columnWidth === undefined
      ? { top: tile.top, height: tile.height, left: gridLeftOffset, right: 0 }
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
        tileHeight={tile.height}
        compact
      />
    </View>
  )
}

/** A time and the tile beside it. The time goes above when large text would cut it. */
function SlotRow({
  time,
  timeColor,
  gutterWidth,
  children,
}: {
  time: string
  timeColor: string
  gutterWidth: number
  children: ReactNode
}) {
  const stacked = useIsAccessibilityTextSize()
  return (
    <View style={stacked ? styles.slotStack : styles.slotRow}>
      <ThemedText
        type="captionSmall"
        numberOfLines={1}
        style={[
          styles.tabular,
          !stacked && [styles.slotTime, { width: gutterWidth }],
          { color: timeColor },
        ]}
      >
        {time}
      </ThemedText>
      <View style={!stacked && styles.slotTile}>{children}</View>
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
  const theme = useTheme()
  const gutterWidth = gutterWidthFor(uses24HourClock)
  const startLabel = event.allDay
    ? t("home.agenda.allDay")
    : formatSlotStartTime(event.startsAt, locale, displayZone, uses24HourClock)
  return (
    <SlotRow
      time={startLabel}
      timeColor={theme.calendarWeekday}
      gutterWidth={gutterWidth}
    >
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
    </SlotRow>
  )
}

function FooterInlineAction({
  testID,
  label,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = "button",
  expanded,
  trailingIcon,
  tone,
  onPress,
}: {
  testID: string
  label: string
  accessibilityLabel: string
  accessibilityHint?: string | undefined
  accessibilityRole?: "button" | "link"
  expanded?: boolean | undefined
  trailingIcon?: {
    ios: "chevron.down" | "chevron.up"
    android: MaterialGlyph
  }
  tone: "secondary" | "action"
  onPress: () => void
}) {
  const theme = useTheme()
  const iconColor = tone === "action" ? theme.actionText : theme.textSecondary
  return (
    <Pressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      hitSlop={LINK_HIT_SLOP}
      onPress={onPress}
      android_ripple={
        Platform.OS === "ios"
          ? undefined
          : { color: theme.ripple, borderless: true }
      }
      style={({ pressed }) =>
        pressed && Platform.OS === "ios" ? styles.pressed : null
      }
    >
      <View style={styles.footerActionRow}>
        <ThemedText type={tone === "action" ? "label" : "footnote"} tone={tone}>
          {label}
        </ThemedText>
        {trailingIcon === undefined ? null : (
          <Icon
            ios={trailingIcon.ios}
            android={trailingIcon.android}
            size={IconSize.small}
            color={iconColor}
            scaling="fixed"
          />
        )}
      </View>
    </Pressable>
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
  laneStyle?: StyleProp<ViewStyle>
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
  laneStyle,
  onOpenDay,
}: HomeEveningScheduleProps) {
  const { t } = useTranslation()
  const theme = useTheme()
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
      <View style={laneStyle}>
        {remainingPersonal.length > 0 ? (
          <View testID="home-still-today" style={styles.eveningBlock}>
            <View style={styles.previewHeader}>
              <ThemedText
                accessibilityRole="header"
                testID="home-still-today-title"
                type="label"
                tone="secondary"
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
                type="label"
                tone="secondary"
                style={styles.previewTitle}
              >
                {labels.title}
              </ThemedText>
              <FooterInlineAction
                accessibilityRole="link"
                testID="home-next-day-open"
                label={`${t("home.calendarPreview.openCalendar")} ›`}
                accessibilityLabel={t("home.nextDay.openLabel", {
                  day: labels.dayName,
                })}
                accessibilityHint={t("home.comingUp.dayHint")}
                tone="action"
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
          </View>
        ) : (
          <View testID="home-holiday-empty" style={styles.holidayWrap}>
            <ThemedText type="headline">{holidayMessage}</ThemedText>
            {updatedText === undefined ? null : (
              <ThemedText
                testID="home-updated"
                type="footnote"
                tone="secondary"
              >
                {updatedText}
              </ThemedText>
            )}
          </View>
        )}
      </View>

      {(preview !== undefined && preview.hidden > 0) || finished.length > 0 ? (
        <View style={styles.footerBar}>
          <Separator color={theme.calendarGridLine} />
          <View style={[laneStyle, styles.previewFooter]}>
            <View style={styles.footerLeft}>
              {finished.length > 0 ? (
                <FooterInlineAction
                  testID="home-earlier"
                  label={
                    showEarlier
                      ? t("home.later.hideMore")
                      : t("home.agenda.earlier", { count: finished.length })
                  }
                  accessibilityLabel={t("home.agenda.earlierLabel", {
                    count: finished.length,
                  })}
                  expanded={showEarlier}
                  trailingIcon={
                    showEarlier
                      ? { ios: "chevron.up", android: "expand_less" }
                      : { ios: "chevron.down", android: "expand_more" }
                  }
                  tone="secondary"
                  onPress={() => setShowEarlier((shown) => !shown)}
                />
              ) : null}
            </View>
            {preview !== undefined && preview.hidden > 0 ? (
              <ThemedText type="footnote" tone="secondary">
                {t("home.comingUp.more", { count: preview.hidden })}
              </ThemedText>
            ) : null}
          </View>
        </View>
      ) : null}

      {showEarlier && finished.length > 0 ? (
        <View
          testID="home-earlier-list"
          style={[laneStyle, styles.earlierList]}
        >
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
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  previewTitle: { flex: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
  timelineFrame: {
    paddingVertical: HOUR_LABEL_HALF,
  },
  timelineCanvas: {
    position: "relative",
  },
  hourLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  hourLabelBox: {
    position: "absolute",
    left: 0,
    height: HOUR_LABEL_HEIGHT,
    justifyContent: "center",
  },
  hourLabel: {
    textAlign: "right",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  hourRuleBox: {
    position: "absolute",
    right: 0,
  },
  nowRuleWrap: {
    position: "absolute",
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
  footerBar: {
    marginTop: Spacing.two,
  },
  previewFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingVertical: Spacing.twoHalf,
  },
  footerActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
  footerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  pressed: { opacity: StateOpacity.pressed },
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
    textAlign: "right",
    paddingTop: Spacing.two,
    includeFontPadding: false,
  },
  slotTile: { flex: 1 },
  slotStack: { gap: Spacing.one },
  earlierList: {
    paddingBottom: Spacing.twoHalf,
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
