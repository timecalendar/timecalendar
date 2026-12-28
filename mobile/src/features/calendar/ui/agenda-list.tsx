import { router } from "expo-router"
import {
  cloneElement,
  type ReactElement,
  type Ref,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import {
  Alert,
  Platform,
  type RefreshControlProps,
  SectionList,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import {
  FullWidthMenuView,
  type MenuComponentRef,
  MenuView,
  useFloatingTabBarCover,
} from "@/components/chrome"
import {
  Button,
  EventSurface,
  EventSurfaceText,
  haptics,
  Icon,
  ThemedText,
  useEventSurfaceAppearance,
} from "@/design"
import {
  type AppLocale,
  type CalendarEvent,
  displayEventTitle,
  eventKey,
  eventStateLabel,
  formatDayHeaderParts,
  formatMonthYear,
  formatTimeRange,
  groupEventsByDay,
  personalEventFormRoute,
} from "@/features/calendar/data"
import {
  type ChecklistProgress,
  ChecklistProgressIndicator,
  type ChecklistProgressMap,
} from "@/features/event-checklists"
import { useHideActions } from "@/features/hidden-events/data"
import { toDateOnScreen } from "@/features/personal-events/data"
import { usePersonalEventDeletion } from "@/features/personal-events/edits"
import { IconSize, Layout, Radii, Spacing, useTheme } from "@/theme"

import {
  agendaRowAccessibilityActions,
  type AgendaRowAction,
  agendaRowMenuActions,
} from "./agenda-row-menu"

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
// How long the opening scroll may take to land before the list appears and
// Today is offered anyway (a scroll that never reports its target section as
// visible). A slow iPhone needs almost 3 s after a cold start through a link.
export const OPENING_SCROLL_SETTLE_MS = 4000

// How long the opening scroll may be repeated. A short list stops at its end
// with an earlier day above the focus day: that day is never the first one on
// screen, and without a limit a much later refresh would move the list.
export const OPENING_HOLD_MS = 5000
// How often the opening scroll is checked against what the phone could scroll.
const OPENING_CHECK_MS = 200

/**
 * Scrolls to `sectionIndex` when it is a section the list still has. It aims at
 * the section's first event (item 1), not at its header (item 0): the list
 * records every sticky header at offset 0, because it measures the header
 * inside its sticky wrapper. For an event, the list leaves room for the sticky
 * header, so the header still lands at the top.
 */
function scrollToSection(
  list: SectionList<CalendarEvent, AgendaSection> | null,
  sectionIndex: number,
  sectionCount: number,
) {
  if (sectionIndex < 0 || sectionIndex >= sectionCount) return
  list?.scrollToLocation({ sectionIndex, itemIndex: 1, animated: false })
}

/**
 * Lets the screen scroll an Agenda that keeps its key: Today scrolls back to
 * today's section, and a repeated focus request (a deep link to the day
 * already focused) scrolls back to the focus day's section.
 */
export type AgendaListHandle = {
  scrollToToday: () => void
  scrollToFocus: () => void
}

/**
 * Whether an event is still running or ahead on `todayKey` at `now`. A
 * date-only event compares civil days: its stored UTC midnight would end it
 * hours early or late away from UTC.
 */
export function isAgendaEventActive(
  event: CalendarEvent,
  todayKey: string,
  now: Date,
): boolean {
  return event.kind === "date-only"
    ? event.endDay > todayKey
    : event.endsAt.getTime() > now.getTime()
}

/**
 * The "up next" row: the first active event that takes place, on today's section or later. Keyed
 * by section too, so a multi-day event is marked on one day only. Days read from a later day than
 * today on have no such row: a nearer event may exist in the days that were not read.
 */
export function findUpcomingAgendaRow(
  sections: readonly { key: string; data: readonly CalendarEvent[] }[],
  window: { fromDay: string },
  todayKey: string,
  now: Date,
): { sectionKey: string; rowKey: string } | undefined {
  if (window.fromDay > todayKey) return undefined
  for (const section of sections) {
    if (section.key < todayKey) continue
    const event = section.data.find(
      (candidate) =>
        !candidate.canceled && isAgendaEventActive(candidate, todayKey, now),
    )
    if (event !== undefined)
      return { sectionKey: section.key, rowKey: agendaRowKey(event) }
  }
  return undefined
}

/** A row key unique across sources (a synced and a personal uid may collide). */
export function agendaRowKey(event: CalendarEvent): string {
  return `${event.identity.source}:${eventKey(event.identity)}`
}

/**
 * `VirtualizedSectionList._convertViewable` invokes `keyExtractor` for every
 * viewable token — including section headers, whose item is an `AgendaSection`
 * without `identity`. Handle both shapes so `onViewableItemsChanged` never throws.
 */
export function agendaKeyExtractor(
  item: CalendarEvent | AgendaSection,
  index: number,
): string {
  if ("identity" in item && item.identity !== undefined) {
    return agendaRowKey(item)
  }
  return "key" in item && typeof item.key === "string"
    ? item.key
    : `section:${index}`
}

export function AgendaList({
  ref,
  events,
  ready = true,
  uses24HourClock = null,
  onAwayFromTodayChange,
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
  ref?: Ref<AgendaListHandle> | undefined
  events: readonly CalendarEvent[]
  /** False until the local read settles: the opening scroll waits for it. */
  ready?: boolean
  /** The device clock preference; `false` formats times on a 12-hour clock. */
  uses24HourClock?: boolean | null
  /** Whether today's section has scrolled out of view. */
  onAwayFromTodayChange?: ((away: boolean) => void) | undefined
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
  const tabBarCover = useFloatingTabBarCover()
  const listRef = useRef<SectionList<CalendarEvent, AgendaSection>>(null)
  const scrolled = useRef(false)
  const scrollRetries = useRef(0)
  // The day the latest scroll asked for: a failed measurement retries it, not
  // the opening target. A day and not an index, which would point to another
  // day once days are added or removed above it.
  const pendingScrollKeyRef = useRef<string | null>(null)
  // The current section keys, read by deferred scrolls (a retry frame) that
  // may run after the sections changed.
  const sectionKeysRef = useRef<readonly string[]>([])
  const retryFrameRef = useRef<number | null>(null)
  // One automatic "load more" per window end: onEndReached can fire again for
  // the same content (a re-layout), and the window only grows when it moves.
  const loadedThrough = useRef<string | undefined>(undefined)
  // The same for earlier days at the window start, and at most once per user
  // drag. The list opens at its top before the opening scroll lands on the
  // focus day, and on iOS maintainVisibleContentPosition shifts the offset
  // natively after earlier days land: until JS hears of the new offset the
  // list still reads as at its start. Without a fresh drag per load, each
  // landing would read the next stretch, a runaway into earlier months.
  const loadedFrom = useRef<string | undefined>(undefined)
  const earlierArmed = useRef(false)
  const { onAction: onRowAction, question } = useAgendaRowActions(onPressEvent)
  const [openingScrollDone, setOpeningScrollDone] = useState(false)
  // The waits of the opening start here and not at mount: a busy phone can lay
  // the list out seconds later, and nothing scrolls before.
  const [laidOut, setLaidOut] = useState(false)
  // How many times the opening scroll started: each start gets its own checks
  // and its own end.
  const [openings, setOpenings] = useState(0)
  // The day the opening scroll must put at the top. A native scroll stops at
  // the end of the rows rendered so far, and the list renders the rest later,
  // so the scroll is repeated as the list grows until that day is the first
  // one on screen, the user goes elsewhere, or OPENING_HOLD_MS elapses.
  const openingHoldKeyRef = useRef<string | null>(null)
  // The list's size as the app knows it, and how far the phone could scroll at
  // its last scroll event: 0 until one, since a list that cannot move sends none.
  const listSizeRef = useRef({ content: 0, view: 0 })
  const phoneRangeRef = useRef(0)
  // The title bar of the iPhone gets its real height late. The list's own
  // height changes with it, and iOS then moves the rows by the difference, so
  // the day that landed is asked for again: at once, then at the next checks,
  // since no event tells when iOS is done.
  const landedKeyRef = useRef<string | null>(null)
  const landingChecksRef = useRef(0)
  const visibleKeysRef = useRef<readonly string[]>([])
  const [visibleSectionKeys, setVisibleSectionKeys] = useState<
    readonly string[]
  >([])
  // Ends every automatic scroll, queued ones included: the opening is over,
  // the user took over, or asked for another day.
  const [stopAutoScroll] = useState(() => () => {
    openingHoldKeyRef.current = null
    landedKeyRef.current = null
    pendingScrollKeyRef.current = null
    if (retryFrameRef.current !== null)
      cancelAnimationFrame(retryFrameRef.current)
    retryFrameRef.current = null
  })

  // The user scrolls, touches a day, refreshes or asks for more days: the list
  // is theirs, and an opening scroll still to come is dropped too. An empty
  // list the read has settled on (`waiting`) keeps it for the first days.
  const [takeOver] = useState(() => (waiting: boolean) => {
    stopAutoScroll()
    if (waiting) return
    scrolled.current = true
    setOpeningScrollDone(true)
  })
  // Stable for the list's lifetime: VirtualizedList reads the viewability
  // callback once, so it only records which day sections are on screen.
  const [onViewableItemsChanged] = useState(
    () =>
      ({
        viewableItems,
      }: {
        viewableItems: readonly { section?: AgendaSection }[]
      }) => {
        const keys = [
          ...new Set(
            viewableItems.flatMap((token) => {
              const key = token.section?.key
              return key === undefined ? [] : [key]
            }),
          ),
        ]
        visibleKeysRef.current = keys
        const landed = openingHoldKeyRef.current
        if (landed !== null && keys[0] === landed) {
          stopAutoScroll()
          landedKeyRef.current = landed
          setOpeningScrollDone(true)
        }
        setVisibleSectionKeys((current) =>
          current.length === keys.length &&
          current.every((key, index) => key === keys[index])
            ? current
            : keys,
        )
      },
  )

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

  const targetSectionKey = sections[targetSection]?.key
  useEffect(() => {
    sectionKeysRef.current = sections.map((section) => section.key)
  })
  useEffect(
    () => () => {
      if (retryFrameRef.current !== null)
        cancelAnimationFrame(retryFrameRef.current)
    },
    [],
  )

  // Scrolls to the day `key` wherever its section is now, if it still has one.
  const [scrollToDay] = useState(() => (key: string) => {
    pendingScrollKeyRef.current = key
    scrollToSection(
      listRef.current,
      sectionKeysRef.current.indexOf(key),
      sectionKeysRef.current.length,
    )
  })

  // Heads for the day `key` until it lands: the opening, or its new day.
  const [openOn] = useState(() => (key: string) => {
    stopAutoScroll()
    openingHoldKeyRef.current = key
    scrollRetries.current = 0
    scrollToDay(key)
  })

  // Today's section, or the first day after it when today has no events.
  const todaySection = sections.findIndex((section) => section.key >= todayKey)

  // Opens on the focus day (today, or the day the user navigated to) once the
  // read has settled, not on the week-old days above it or on a partial read.
  // Only once: later reads and "Show earlier days" must not yank the user back.
  // A read that settles empty does not latch: the scroll waits for sections.
  const hasSections = sections.length > 0
  const waitingForDays = ready && !hasSections
  useEffect(() => {
    if (!ready || scrolled.current || !hasSections) return
    const frame = requestAnimationFrame(() => {
      if (scrolled.current) return
      scrolled.current = true
      // The first section is already where the list opens.
      if (targetSection > 0 && targetSectionKey !== undefined) {
        openOn(targetSectionKey)
        // Settled once the target section is on screen (below), the user
        // scrolls, or the fallback elapses.
        setOpenings((count) => count + 1)
      } else {
        setOpeningScrollDone(true)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [ready, hasSections, targetSection, targetSectionKey, openOn])

  // A sync can add the focus day, or remove the day found in its place, while
  // the opening is still on its way there. When it leaves no day at all, the
  // opening starts again with the first days that come back.
  useEffect(() => {
    const held = openingHoldKeyRef.current
    if (held === null || held === targetSectionKey) return
    if (targetSectionKey !== undefined) return openOn(targetSectionKey)
    stopAutoScroll()
    scrolled.current = false
  }, [targetSectionKey, openOn, stopAutoScroll])

  // Until the opening scroll lands, the list shows days that nobody asked for.
  const isOpening = targetSection > 0 && !openingScrollDone

  // The fallback when the target day never reports itself on screen.
  useEffect(() => {
    if (!isOpening || !laidOut) return
    const fallback = setTimeout(
      () => setOpeningScrollDone(true),
      OPENING_SCROLL_SETTLE_MS,
    )
    return () => clearTimeout(fallback)
  }, [isOpening, laidOut])

  // Android runs a scroll before the layout changes of the same batch, so the
  // opening scroll can stop at the end of the old, shorter list, and no event
  // tells when the new height is in place. It is repeated until the phone
  // reports the scroll range the app knows. The opening is over after a while,
  // wherever it landed.
  useEffect(() => {
    if (openings === 0 || !laidOut) return
    let seenKey: string | null = null
    const check = setInterval(() => {
      const landed = landedKeyRef.current
      if (landed !== null) {
        if (landingChecksRef.current === 0) return
        landingChecksRef.current -= 1
        scrollToDay(landed)
        return
      }
      const key = openingHoldKeyRef.current
      if (key === null) return clearInterval(check)
      // The list is at its end: the day is on screen and will not be the first.
      const visible = visibleKeysRef.current
      if (visible.includes(key)) {
        seenKey = key
        setOpeningScrollDone(true)
      }
      // A scroll to a guessed place can stop on other days for good. On the
      // iPhone, a day that was on screen and left it is the user's doing: a tap
      // on the status bar is only reported once the list is at its top.
      const hasLeft = Platform.OS === "ios" && seenKey === key
      const isElsewhere =
        visible.length > 0 && !visible.includes(key) && !hasLeft
      const { content, view } = listSizeRef.current
      if (view === 0 || retryFrameRef.current !== null) return
      if (
        !isElsewhere &&
        phoneRangeRef.current >= Math.max(0, content - view) - 1
      )
        return
      scrollRetries.current = 0
      scrollToDay(key)
    }, OPENING_CHECK_MS)
    const end = setTimeout(() => {
      // While the hold lasts, a queued scroll is always its own.
      if (openingHoldKeyRef.current !== null || landedKeyRef.current !== null)
        stopAutoScroll()
      // Nothing scrolls from here on, so nothing may hide the list again.
      setOpeningScrollDone(true)
      clearInterval(check)
    }, OPENING_HOLD_MS)
    return () => {
      clearInterval(check)
      clearTimeout(end)
    }
  }, [openings, laidOut, scrollToDay, stopAutoScroll])

  // Scrolls to `key` on the next frame, unless the user takes over before it.
  // Only the latest request is kept.
  const queueScroll = (key: string) => {
    if (retryFrameRef.current !== null)
      cancelAnimationFrame(retryFrameRef.current)
    retryFrameRef.current = requestAnimationFrame(() => {
      retryFrameRef.current = null
      scrollToDay(key)
    })
  }

  // Repeats the opening scroll once the new size is laid out.
  const holdOpeningScroll = () => {
    if (openingHoldKeyRef.current === null) return
    scrollRetries.current = 0
    queueScroll(openingHoldKeyRef.current)
  }

  const requestScroll = (key: string | undefined) => {
    stopAutoScroll()
    if (key === undefined) return
    scrollRetries.current = 0
    scrollToDay(key)
  }
  useImperativeHandle(ref, () => ({
    scrollToToday: () => {
      takeOver(waitingForDays)
      requestScroll(sections[todaySection]?.key)
    },
    scrollToFocus: () => {
      // A second link to the same day must not end an opening on its way.
      const isHeld = openingHoldKeyRef.current !== null
      if (isHeld && targetSectionKey !== undefined) openOn(targetSectionKey)
      else requestScroll(targetSectionKey)
    },
  }))

  const todaySectionKey = sections[todaySection]?.key
  const awayFromToday =
    openingScrollDone &&
    todaySectionKey !== undefined &&
    visibleSectionKeys.length > 0 &&
    !visibleSectionKeys.includes(todaySectionKey)
  useEffect(() => {
    onAwayFromTodayChange?.(awayFromToday)
  }, [awayFromToday, onAwayFromTodayChange])

  // The "next upcoming" row carries the now/upcoming indicator. Read from the
  // sorted groups so it is stable with the rendered order.
  // Kept as two strings: the minute clock makes a new object every tick, which
  // would hand the list a new renderItem and re-render every mounted row.
  const upcoming = findUpcomingAgendaRow(sections, window, todayKey, now)
  const upcomingSectionKey = upcoming?.sectionKey
  const upcomingRowKey = upcoming?.rowKey

  return (
    <>
      <SectionList
        ref={listRef}
        testID="agenda-section-list"
        sections={sections}
        keyExtractor={agendaKeyExtractor}
        // iOS: clears the translucent tab bar at the bottom. The list starts
        // below any status banner, so no top inset is added.
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[
          laneStyle,
          styles.content,
          Platform.OS === "android" && {
            paddingBottom: Layout.fabClearance + tabBarCover,
          },
        ]}
        // Android draws the right day almost at once: hiding only delays it.
        style={Platform.OS === "ios" && isOpening && styles.opening}
        stickySectionHeadersEnabled
        // Half the default render window: the rows are cheap to re-measure, and
        // fewer mounted cells keep long Agenda scrolls smooth on Android.
        windowSize={11}
        // Only preserve scroll position once sections exist. VirtualizedList
        // adds +1 for ListHeaderComponent ("Show earlier days"), so keeping MVCP
        // enabled on an empty list sets minIndexForVisible=1 on RCTScrollView,
        // anchoring onto the "Show more days" footer and scrolling newly added
        // events off the top of the viewport on iOS.
        maintainVisibleContentPosition={
          sections.length > 0 ? { minIndexForVisible: 0 } : undefined
        }
        // A pull to refresh is the user's too. On Android the refresh container
        // takes that gesture, so the list never reports a drag.
        refreshControl={
          refreshControl &&
          cloneElement(refreshControl, {
            onRefresh: () => {
              takeOver(waitingForDays)
              refreshControl.props.onRefresh?.()
            },
          })
        }
        // Scrolling near the end reads the next stretch of days, as Calendar's
        // list does; the "Show more days" footer stays as the accessible trigger.
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (loadedThrough.current === window.toDay) return
          loadedThrough.current = window.toDay
          onShowLater()
        }}
        // Scrolling up near the start reads the previous stretch the same way;
        // maintainVisibleContentPosition keeps the day on screen in place while
        // the earlier days land above it. "Show earlier days" stays as the
        // accessible trigger.
        onStartReachedThreshold={0.5}
        onStartReached={() => {
          if (!earlierArmed.current || loadedFrom.current === window.fromDay)
            return
          earlierArmed.current = false
          loadedFrom.current = window.fromDay
          onShowEarlier()
        }}
        onViewableItemsChanged={onViewableItemsChanged}
        // Both raise how far the list can scroll: more rendered rows, or a
        // shorter list once the tab bar takes its space.
        onContentSizeChange={(_width, height) => {
          listSizeRef.current.content = height
          holdOpeningScroll()
        }}
        onLayout={({ nativeEvent }) => {
          const { height } = nativeEvent.layout
          const { view } = listSizeRef.current
          listSizeRef.current.view = height
          setLaidOut(true)
          if (view > 0 && height !== view) landingChecksRef.current = 2
          if (landedKeyRef.current !== null) queueScroll(landedKeyRef.current)
          else holdOpeningScroll()
        }}
        onScroll={({ nativeEvent }) => {
          const { contentSize, layoutMeasurement } = nativeEvent
          phoneRangeRef.current = Math.max(
            0,
            contentSize.height - layoutMeasurement.height,
          )
        }}
        // The list never moves under a finger. A touch comes before the drag, and
        // before Android's refresh container takes the gesture.
        onTouchStart={() => {
          if (hasSections) takeOver(false)
        }}
        onScrollBeginDrag={() => {
          takeOver(waitingForDays)
          earlierArmed.current = true
        }}
        // The status bar of the iPhone: no touch and no drag reach the list.
        onScrollToTop={() => takeOver(waitingForDays)}
        onScrollToIndexFailed={(info) => {
          const key = pendingScrollKeyRef.current
          if (key === null || scrollRetries.current >= MAX_SCROLL_RETRIES)
            return
          scrollRetries.current += 1
          listRef.current?.getScrollResponder()?.scrollTo({
            y: info.averageItemLength * info.index,
            animated: false,
          })
          // Bounded by MAX_SCROLL_RETRIES: one retry per failed measurement.
          queueScroll(key)
        }}
        ListHeaderComponent={
          <Button
            variant="text"
            size="small"
            label={t("calendar.agenda.showEarlier")}
            testID="agenda-show-earlier"
            onPress={() => {
              takeOver(waitingForDays)
              onShowEarlier()
            }}
          />
        }
        ListFooterComponent={
          <Button
            variant="text"
            size="small"
            label={t("calendar.agenda.showLater")}
            testID="agenda-show-later"
            onPress={() => {
              takeOver(waitingForDays)
              onShowLater()
            }}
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
        renderItem={({ item, section }) => (
          <EventTile
            event={item}
            progress={checklistProgress.get(eventKey(item.identity))}
            locale={locale}
            zone={displayZone}
            uses24HourClock={uses24HourClock}
            upcoming={
              section.key === upcomingSectionKey &&
              agendaRowKey(item) === upcomingRowKey
            }
            onPress={() => {
              haptics.selection()
              onPressEvent(item)
            }}
            onAction={(action) => onRowAction(item, action)}
          />
        )}
      />
      {question}
    </>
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
  uses24HourClock,
  upcoming,
  onPress,
  onAction,
}: {
  event: CalendarEvent
  progress: ChecklistProgress | undefined
  locale: AppLocale
  zone: string
  uses24HourClock: boolean | null
  upcoming: boolean
  onPress: () => void
  onAction: (action: AgendaRowAction) => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const menuRef = useRef<MenuComponentRef>(null)
  const ios = Platform.OS === "ios"
  // Android: the Compose menu (a Host, a ComposeView and a popup) mounts only
  // once the row is long-pressed and unmounts when it closes, so a scroll
  // through the list builds no native menu per row.
  const [androidMenuMounted, setAndroidMenuMounted] = useState(false)
  const showMenuOnMount = useRef(false)
  useEffect(() => {
    if (!androidMenuMounted || !showMenuOnMount.current) return
    showMenuOnMount.current = false
    menuRef.current?.show()
  }, [androidMenuMounted])
  const openAndroidMenu = () => {
    if (androidMenuMounted) {
      menuRef.current?.show()
      return
    }
    showMenuOnMount.current = true
    setAndroidMenuMounted(true)
  }
  const closeAndroidMenu = () => setAndroidMenuMounted(false)
  const actions = agendaRowMenuActions(event, t)
  // An all-day event shows an "all day" label, not a "02:00 – 02:00" time range
  // (an all-day event is stored as UTC midnight — its local time is meaningless).
  const time = event.allDay
    ? t("calendar.allDay")
    : formatTimeRange(
        event.startsAt,
        event.endsAt,
        locale,
        zone,
        uses24HourClock,
      )
  const location = event.location ?? ""
  const title = displayEventTitle(event.title, t("calendar.event.noTitle"))

  const progressLabel = eventStateLabel(t, progress, event.series !== undefined)
  const eventLabel =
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

  // The 4pt bar is decorative: the tile itself announces "up next".
  const canceledLabel = t("home.agenda.canceled")
  const label = event.canceled
    ? `${canceledLabel}, ${eventLabel}`
    : upcoming
      ? `${t("calendar.agenda.nowLabel")}, ${eventLabel}`
      : eventLabel

  const surface = (
    <EventSurface
      eventColor={event.color}
      testID={
        progress === undefined
          ? `agenda-event-${eventKey(event.identity)}`
          : `agenda-event-${eventKey(event.identity)}-progress-${progress.completed}-${progress.total}`
      }
      accessibilityLabel={label}
      onPress={onPress}
      // iOS opens a native context menu on long press; Android's anchored
      // menu opens from here, since the surface owns the touch.
      onLongPress={ios ? undefined : openAndroidMenu}
      accessibilityActions={agendaRowAccessibilityActions(actions)}
      onAccessibilityAction={({ nativeEvent }) =>
        onAction(nativeEvent.actionName as AgendaRowAction)
      }
      // A day's events stack: a short tile fits more of the days on screen.
      // No flexGrow: inside the iOS context menu's trigger (a column laid out
      // as its own Yoga root, with an at-most height) it would stretch the
      // card to the whole height the host offers.
      density="list"
      hollow={event.canceled}
    >
      <EventTileTitle event={event} title={title} />
      <EventSurfaceText type="footnote" numberOfLines={2}>
        {event.canceled ? `${canceledLabel}, ${time}` : time}
      </EventSurfaceText>
      {location.length > 0 && (
        <EventSurfaceText type="footnote" numberOfLines={1}>
          {location}
        </EventSurfaceText>
      )}
      <ChecklistProgressIndicator progress={progress} />
      <RepeatSymbol event={event} />
    </EventSurface>
  )

  return (
    <View style={styles.row}>
      <View
        accessible={false}
        importantForAccessibility="no"
        testID={upcoming ? "agenda-upcoming-indicator" : undefined}
        style={[
          styles.indicatorColumn,
          upcoming && { backgroundColor: theme.primary },
        ]}
      />
      {ios ? (
        // The iOS context menu hosts the card as its own layout root, where
        // it would shrink to its text: FullWidthMenuView gives it the row's width.
        <FullWidthMenuView
          ref={menuRef}
          testID={`agenda-menu-${eventKey(event.identity)}`}
          actions={actions}
          shouldOpenOnLongPress
          onPressAction={({ nativeEvent }) =>
            onAction(nativeEvent.event as AgendaRowAction)
          }
          style={styles.tile}
        >
          {surface}
        </FullWidthMenuView>
      ) : (
        // Android's @expo/ui MenuView wraps children in Host(matchContents),
        // which shrink-wraps cards to their text width. Render the card
        // full-width and anchor the popup menu beside it for onLongPress.
        <View style={styles.tile}>
          {surface}
          {androidMenuMounted && (
            <View pointerEvents="box-none" style={styles.androidMenuAnchor}>
              <MenuView
                ref={menuRef}
                testID={`agenda-menu-${eventKey(event.identity)}`}
                actions={actions}
                shouldOpenOnLongPress
                onCloseMenu={closeAndroidMenu}
                onPressAction={({ nativeEvent }) => {
                  closeAndroidMenu()
                  onAction(nativeEvent.event as AgendaRowAction)
                }}
              >
                <View
                  pointerEvents="none"
                  style={styles.androidMenuAnchorBox}
                />
              </MenuView>
            </View>
          )}
        </View>
      )}
    </View>
  )
}

function EventTileTitle({
  event,
  title,
}: {
  event: CalendarEvent
  title: string
}) {
  return (
    <EventSurfaceText
      type="label"
      numberOfLines={2}
      style={[
        event.canceled && styles.canceledTitle,
        event.series && styles.besideRepeatSymbol,
      ]}
    >
      {title}
    </EventSurfaceText>
  )
}

/** In the corner of the card of an event that repeats. The label says it aloud. */
function RepeatSymbol({ event }: { event: CalendarEvent }) {
  const appearance = useEventSurfaceAppearance()
  if (!event.series || appearance === undefined) return null
  return (
    <View pointerEvents="none" style={styles.repeatSymbol}>
      <Icon
        ios="repeat"
        android="repeat"
        size={IconSize.small}
        color={appearance.secondaryForeground}
        scaling="fixed"
        testID={`agenda-repeat-${eventKey(event.identity)}`}
      />
    </View>
  )
}

function useAgendaRowActions(onOpen: (event: CalendarEvent) => void) {
  const { t } = useTranslation()
  const { hideByUid } = useHideActions()
  const { requestDelete, question } = usePersonalEventDeletion()

  const confirmDelete = async ({
    identity: { uid, day },
    series,
    startsAt,
    title,
  }: CalendarEvent) => {
    const outcome = await requestDelete(
      toDateOnScreen({ uid, day, series, startsAt }),
      displayEventTitle(title, t("calendar.event.noTitle")),
    )
    if (outcome === "changed")
      Alert.alert(t("personalEvents.scope.eventChanged"))
    else if (outcome === "failed")
      Alert.alert(t("calendar.agenda.menu.deleteError"))
  }

  const onAction = (event: CalendarEvent, action: AgendaRowAction) => {
    if (action === "open") {
      haptics.selection()
      onOpen(event)
    } else if (action === "edit") {
      haptics.selection()
      router.push(personalEventFormRoute(event.identity))
    } else if (action === "delete") {
      void confirmDelete(event)
    } else if (action === "hide") {
      if (hideByUid(event.id)) haptics.success()
      else {
        haptics.error()
        Alert.alert(t("calendar.agenda.menu.hideError"))
      }
    }
  }
  return { onAction, question }
}

const styles = StyleSheet.create({
  opening: { opacity: 0 },
  repeatSymbol: {
    position: "absolute",
    end: Spacing.twoHalf,
    top: Spacing.two + Spacing.one,
  },
  besideRepeatSymbol: { paddingEnd: IconSize.small + Spacing.one },
  canceledTitle: { textDecorationLine: "line-through" },
  content: {
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  dayHeader: { paddingVertical: Spacing.one },
  monthLabel: { paddingTop: Spacing.two, paddingBottom: Spacing.one },
  dayRow: {
    flexDirection: "row",
    flexWrap: "wrap",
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
  androidMenuAnchor: {
    position: "absolute",
    top: 0,
    start: 0,
  },
  androidMenuAnchorBox: {
    width: 1,
    height: 1,
  },
})
