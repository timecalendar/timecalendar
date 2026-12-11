import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  type LayoutChangeEvent,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native"

import { EventSurface, EventSurfaceText, ThemedText } from "@/design"
import {
  addDaysInZone,
  type AppLocale,
  type CalendarEvent,
  displayEventTitle,
  eventHeight,
  formatHourStartLabel,
  formatTimeRange,
  hourLabels,
  HOURS_COLUMN_WIDTH,
  layoutOverlaps,
  MIN_TILE_WIDTH,
  minuteToPixel,
  nowIndicatorPosition,
  startOfDayInZone,
} from "@/features/calendar/data"
import {
  ChecklistProgressIndicator,
  type ChecklistProgressMap,
} from "@/features/event-checklists"
import { type HourRange, wallClockSpanInDay } from "@/features/home/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { MinTouchTarget, Radii, Spacing, useTheme } from "@/theme"

import { homeEventOpenLabel } from "./event-accessibility"

// The home today mini-timeline (D5) — PRESENTATIONAL (70% floor) and the FIRST
// RENDERING consumer of the salvaged overlap engine (ADR 019's salvage payoff). A
// plain feature-owned absolute-positioned grid: hour lines + a hours
// column from `hourLabels`, event tiles placed by `layoutOverlaps` (horizontal
// column packing) + `minuteToPixel`/`eventHeight` (vertical placement, the salvaged
// math) at the Flutter-parity 70px/hour zoom. The hour window is the dynamic range
// from the home `dynamicHourRange` selector. A brand now-indicator shows only when
// the displayed day is today. Reuses MIN_TILE_WIDTH text-hiding for narrow columns.

// Flutter home zoom (`hourHeight = 70`) — a home concern passed as `pixelsPerHour`,
// not a grid constant (the day/week DEFAULT_PIXELS_PER_HOUR = 60 stays).
const HOME_PIXELS_PER_HOUR = 70

// The hour column follows the device's 12/24-hour setting like the calendar
// gutter. The window can close on midnight (end hour 24): a 24-hour clock reads
// "24:00" there, a 12-hour one wraps to "12 AM".
function homeHourLabel(
  hour: number,
  locale: AppLocale,
  uses24HourClock: boolean | null,
): string {
  if (hour === 24 && uses24HourClock !== false) return "24:00"
  return formatHourStartLabel(hour % 24, locale, uses24HourClock)
}

const MS_PER_MINUTE = 60_000

// One placed-or-not Home tile: the event, its VISIBLE wall-clock minutes (the
// day span clamped to the hour window, which drives top/height), and its
// wall-clock interval on the day (`startsAt`/`endsAt`, ms since the day's
// wall-clock midnight) — the shape `layoutOverlaps` packs. Positions read the
// DISPLAY zone's wall clock exactly like the Calendar timeline
// (`wallClockSpanInDay`, timezone design D4): on a fall-back day 01:15 before
// and after the fold occupy the same pixels, so they share the row in two
// columns instead of being drawn on top of each other.
interface HomeTile {
  identity: CalendarEvent["identity"]
  event: CalendarEvent
  startsAt: Date
  endsAt: Date
  startMinute: number
  durationMinutes: number
}

function homeTile(
  event: CalendarEvent,
  day: Date,
  range: HourRange,
  zone: string,
): HomeTile {
  const dayStart = startOfDayInZone(day, zone)
  const dayEnd = addDaysInZone(dayStart, 1, zone)
  const span = wallClockSpanInDay(event, dayStart, dayEnd, zone)
  const startMinute = Math.max(span.startMinute, range.startHour * 60)
  const endMinute = Math.min(span.endMinute, range.endHour * 60)
  return {
    identity: event.identity,
    event,
    startsAt: new Date(span.startMinute * MS_PER_MINUTE),
    endsAt: new Date(
      Math.max(
        span.startMinute * MS_PER_MINUTE + 1,
        span.endMinute * MS_PER_MINUTE,
      ),
    ),
    startMinute,
    durationMinutes: Math.max(0, endMinute - startMinute),
  }
}

function eventKey(event: CalendarEvent): string {
  return `${event.identity.source}:${event.identity.uid}`
}

function homeOverlapLayout(input: {
  events: readonly CalendarEvent[]
  measuredWidth: number | null
  fontScale: number
  now: Date
  range: HourRange
  displayZone: string
}) {
  if (input.measuredWidth === null || input.fontScale >= 1.3) {
    return { placed: [], usesReflowedList: true }
  }
  const positiveIntervals = input.events.filter(
    (event) => event.endsAt.getTime() > event.startsAt.getTime(),
  )
  if (positiveIntervals.length !== input.events.length) {
    return { placed: [], usesReflowedList: true }
  }
  const measuredWidth = input.measuredWidth
  const placed = [
    ...layoutOverlaps(
      positiveIntervals.map((event) =>
        homeTile(event, input.now, input.range, input.displayZone),
      ),
    ).values(),
  ]
  const usesReflowedList = placed.some((entry) => {
    const width = (entry.endX - entry.startX) * measuredWidth
    const height = eventHeight(entry.item.durationMinutes, HOME_PIXELS_PER_HOUR)
    return width < MinTouchTarget || height < MinTouchTarget
  })
  return { placed, usesReflowedList }
}

export function TodayTimeline({
  events,
  range,
  locale,
  displayZone,
  isToday,
  now,
  checklistProgress,
  onPressEvent,
}: {
  events: CalendarEvent[]
  range: HourRange
  locale: AppLocale
  displayZone: string
  isToday: boolean
  now: Date
  checklistProgress: ChecklistProgressMap
  onPressEvent: (event: CalendarEvent) => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const { fontScale } = useWindowDimensions()
  const uses24HourClock = useUses24HourClock()

  // Overlap columns are device-independent FRACTIONS (startX/endX); only the px
  // multiplier is dynamic. The tile area is flex:1, so its real width is measured
  // via onLayout. Before the first positive layout pass, keep the ordered,
  // interactive reflow presentation instead of guessing from the window.
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null)

  const onTileAreaLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width
    if (Number.isFinite(width) && width > 0 && width !== measuredWidth) {
      setMeasuredWidth(width)
    }
  }

  const startMinute = range.startHour * 60
  const endMinute = range.endHour * 60
  const labels = hourLabels(startMinute, endMinute)
  const gridHeight = minuteToPixel(endMinute, {
    pixelsPerHour: HOME_PIXELS_PER_HOUR,
    startMinute,
  })

  const { placed, usesReflowedList } = homeOverlapLayout({
    events,
    measuredWidth,
    fontScale,
    now,
    range,
    displayZone,
  })
  const timelineWidth = measuredWidth ?? 0
  const nowIndicator = isToday
    ? nowIndicatorPosition(now, displayZone, {
        pixelsPerHour: HOME_PIXELS_PER_HOUR,
        startMinute,
        endMinute,
      })
    : { visible: false, pixel: 0, fraction: 0 }

  const reflowedEvents = usesReflowedList ? (
    <View style={styles.reflowedList} testID="today-timeline-list">
      {events.map((event) => {
        const time = formatTimeRange(
          event.startsAt,
          event.endsAt,
          locale,
          displayZone,
          uses24HourClock,
        )
        const location = event.location ?? ""
        const progress = checklistProgress.get(event.id)
        return (
          <EventSurface
            key={eventKey(event)}
            eventColor={event.color}
            density="compact"
            testID={`today-tile-${event.id}`}
            accessibilityLabel={homeEventOpenLabel(t, event, time, progress)}
            // Every Home event opens Event Details, personal ones included
            // (Edit lives there), so one hint fits both kinds (G3-Mi5).
            accessibilityHint={t("home.event.hint.details")}
            onPress={() => onPressEvent(event)}
          >
            <EventSurfaceText type="callout" numberOfLines={2}>
              {time}
            </EventSurfaceText>
            <EventSurfaceText type="label" numberOfLines={3}>
              {displayEventTitle(event.title, t("calendar.event.noTitle"))}
            </EventSurfaceText>
            {location.length > 0 && (
              <EventSurfaceText type="callout" numberOfLines={2}>
                {location}
              </EventSurfaceText>
            )}
            <ChecklistProgressIndicator progress={progress} />
          </EventSurface>
        )
      })}
    </View>
  ) : null

  return (
    <View testID="today-timeline">
      <View
        testID="today-timeline-geometry"
        style={[
          styles.timelineGeometry,
          usesReflowedList && styles.measuringTimelineGeometry,
        ]}
      >
        <View
          style={[
            styles.hoursColumn,
            !usesReflowedList && { height: gridHeight },
          ]}
        >
          {!usesReflowedList &&
            labels.map((hour) => (
              <View
                key={hour}
                style={[
                  styles.hourLine,
                  {
                    top: minuteToPixel(hour * 60, {
                      pixelsPerHour: HOME_PIXELS_PER_HOUR,
                      startMinute,
                    }),
                  },
                ]}
              >
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  accessibilityRole="text"
                >
                  {homeHourLabel(hour, locale, uses24HourClock)}
                </ThemedText>
              </View>
            ))}
        </View>

        <View
          testID="today-tile-area"
          style={[styles.tileArea, !usesReflowedList && { height: gridHeight }]}
          onLayout={onTileAreaLayout}
        >
          {!usesReflowedList &&
            labels.map((hour) => (
              <View
                key={hour}
                style={[
                  styles.gridLine,
                  {
                    top: minuteToPixel(hour * 60, {
                      pixelsPerHour: HOME_PIXELS_PER_HOUR,
                      startMinute,
                    }),
                    backgroundColor: theme.backgroundSelected,
                  },
                ]}
              />
            ))}

          {!usesReflowedList &&
            placed.map((entry) => {
              const event = entry.item.event
              const geometry = entry.item
              const top = minuteToPixel(geometry.startMinute, {
                pixelsPerHour: HOME_PIXELS_PER_HOUR,
                startMinute,
              })
              const height = eventHeight(
                geometry.durationMinutes,
                HOME_PIXELS_PER_HOUR,
              )
              const left = entry.startX * timelineWidth
              const width = (entry.endX - entry.startX) * timelineWidth
              const showText = width >= MIN_TILE_WIDTH
              const time = formatTimeRange(
                event.startsAt,
                event.endsAt,
                locale,
                displayZone,
                uses24HourClock,
              )
              const location = event.location ?? ""
              const progress = checklistProgress.get(event.id)

              return (
                <EventSurface
                  key={eventKey(event)}
                  eventColor={event.color}
                  placement="absolute"
                  density="compact"
                  testID={`today-tile-${event.id}`}
                  accessibilityLabel={homeEventOpenLabel(
                    t,
                    event,
                    time,
                    progress,
                  )}
                  // Every Home event opens Event Details, personal ones included
                  // (Edit lives there), so one hint fits both kinds (G3-Mi5).
                  accessibilityHint={t("home.event.hint.details")}
                  onPress={() => onPressEvent(event)}
                  style={{ top, left, width, height }}
                >
                  {showText && (
                    <>
                      <EventSurfaceText type="callout" numberOfLines={2}>
                        {displayEventTitle(
                          event.title,
                          t("calendar.event.noTitle"),
                        )}
                      </EventSurfaceText>
                      {location.length > 0 && (
                        <EventSurfaceText type="callout" numberOfLines={1}>
                          {location}
                        </EventSurfaceText>
                      )}
                    </>
                  )}
                  {progress !== undefined && progress.total > 0 && (
                    <View
                      pointerEvents="none"
                      style={styles.tileChecklistBadge}
                    >
                      <ChecklistProgressIndicator
                        progress={progress}
                        variant="compact"
                        bounds={{ width, height }}
                      />
                    </View>
                  )}
                </EventSurface>
              )
            })}

          {!usesReflowedList && nowIndicator.visible && (
            <View
              testID="today-now-indicator"
              accessibilityRole="text"
              accessibilityLabel={t("home.nowLabel")}
              style={[
                styles.nowIndicator,
                { top: nowIndicator.pixel, backgroundColor: theme.primary },
              ]}
            />
          )}
        </View>
      </View>

      {reflowedEvents}
    </View>
  )
}

const styles = StyleSheet.create({
  timelineGeometry: {
    flexDirection: "row",
  },
  measuringTimelineGeometry: {
    height: 0,
    overflow: "hidden",
  },
  hoursColumn: {
    width: HOURS_COLUMN_WIDTH,
    position: "relative",
  },
  hourLine: {
    position: "absolute",
    left: 0,
  },
  tileArea: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
  },
  gridLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  nowIndicator: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 2,
    borderRadius: Radii.pill,
  },
  reflowedList: {
    gap: Spacing.two,
  },
  tileChecklistBadge: {
    position: "absolute",
    right: Spacing.one,
    bottom: Spacing.one,
  },
})
