import {
  type ComponentRef,
  type Ref,
  useContext,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import { useFloatingTabBarCover } from "@/components/chrome"
import {
  type AppLocale,
  type CalendarTimelineMode,
  dayKey,
  type EventDate,
  type FirstWeekday,
  formatClockTime,
  FULL_DAY_END_MINUTE,
  FULL_DAY_START_MINUTE,
  MOUNTED_PAGE_RADIUS,
  nowIndicatorPosition,
  pageAnchor,
  type PageIndex,
  pageIndexOfInstant,
  pageKey,
  type PagePresenter,
} from "@/features/calendar/data"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { useTheme } from "@/theme"

import { OwnedCalendarCanvas } from "./owned-calendar-canvas"
import { type ChooserTile, EventChooser } from "./owned-calendar-chooser"
import { useOwnedCalendarCoordinator } from "./owned-calendar-coordinator"
import {
  type CalendarPageTitleTarget,
  useCalendarFocusRestoration,
} from "./owned-calendar-focus"
import {
  PAGE_CONTENT_HEIGHT,
  useScrollLockProps,
} from "./owned-calendar-geometry"
import {
  OwnedCalendarAllDayOverlay,
  OwnedCalendarDateHeader,
  pageAllDayRows,
} from "./owned-calendar-header"
import { CalendarPage, type PageEventHandlers } from "./owned-calendar-page"
import { useOwnedCalendarPager } from "./owned-calendar-pager"
import {
  pagerPageWidth,
  PagerSlot,
  PagerSlotsContext,
} from "./owned-calendar-pager-slot"
import type {
  CalendarZoomCommand,
  CalendarZoomSettlement,
} from "./owned-calendar-zoom"

export type OwnedCalendarProbeDiagnostic = {
  kind: "target-frame"
  identity: string
  order: number
  frame: Readonly<{ x: number; y: number; width: number; height: number }>
}

export type OwnedCalendarShellHandle = {
  requestZoom: (command: CalendarZoomCommand) => void
  /** Scrolls the timeline vertically so the current minute is in view. */
  scrollToNow: () => void
}

type OwnedCalendarShellProps = {
  ref?: Ref<OwnedCalendarShellHandle>
  heading: string
  pageTitleTarget?: CalendarPageTitleTarget | null
  onContextSettled?: (pageKey: string, titleFocused: boolean) => void
  mode: CalendarTimelineMode
  anchor: Date
  displayZone: string
  locale: AppLocale
  firstWeekday: FirstWeekday
  showWeekends: boolean
  currentDate: Date
  uses24HourClock: boolean | null
  initialVerticalOffset: number
  /** Keep `initialVerticalOffset` on the first measurement instead of seeking now. */
  preserveInitialVerticalOffset?: boolean
  initialPixelsPerHour: number
  presentPage: PagePresenter
  routeFocused?: boolean
  onDateCommitted: (anchor: Date) => void
  onPageWindowChange?: (center: PageIndex) => void
  onVerticalOffsetSettled: (offset: number) => void
  onZoomSettled: (settlement: CalendarZoomSettlement) => void
  /**
   * The settled timeline moved away from (`true`) or back near (`false`) the
   * current minute, measured against the real viewport and zoom.
   */
  onTimelineAwayFromNowChange?: (away: boolean) => void
  onEventPress?: (date: EventDate) => void
  onProbeDiagnostic?:
    | ((diagnostic: OwnedCalendarProbeDiagnostic) => void)
    | undefined
}

const ignore = () => undefined

/** The same object, unless the accessibility probe of a development build listens. */
const withProbe = (
  handlers: PageEventHandlers,
  onProbeDiagnostic: PageEventHandlers["onProbeDiagnostic"],
): PageEventHandlers =>
  onProbeDiagnostic ? { ...handlers, onProbeDiagnostic } : handlers

// Props and the pager are destructured, never spread: the compiler treats a
// rest object as mutable, which would rebuild every page's handlers each render.
export function OwnedCalendarShell({
  ref,
  heading,
  pageTitleTarget,
  onContextSettled,
  mode,
  anchor,
  displayZone,
  locale,
  firstWeekday,
  currentDate,
  uses24HourClock,
  initialVerticalOffset,
  preserveInitialVerticalOffset,
  initialPixelsPerHour,
  presentPage,
  routeFocused,
  onDateCommitted,
  onPageWindowChange,
  onVerticalOffsetSettled,
  onZoomSettled,
  onTimelineAwayFromNowChange,
  onEventPress: onEventActivated,
  onProbeDiagnostic,
}: OwnedCalendarShellProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const reduceMotion = useReducedMotion()
  const shellRef = useRef<ComponentRef<typeof View>>(null)
  const { width: windowWidth } = useWindowDimensions()
  const safeInsets = useContext(SafeAreaInsetsContext)
  const leftInset = safeInsets?.left ?? 0
  const rightInset = safeInsets?.right ?? 0
  const tabBarCover = useFloatingTabBarCover()
  const space = { mode, firstWeekday }
  const anchorIndex = pageIndexOfInstant(space, anchor, displayZone)
  // The canvas reads its initial offset once, on mount: passing every settle's
  // offset would re-render it (and its gesture detector) for nothing.
  const [mountVerticalOffset] = useState(initialVerticalOffset)
  const coordinator = useOwnedCalendarCoordinator({
    anchor,
    mode,
    displayZone,
    currentDate,
    initialVerticalOffset,
    preserveInitialVerticalOffset,
    initialPixelsPerHour,
    tabBarCover,
    onVerticalOffsetSettled,
    onZoomSettled,
    onTimelineAwayFromNowChange,
  })
  const {
    slotSource,
    panGesture,
    mountedIndexes,
    settled,
    moving,
    isMoving,
    step,
  } = useOwnedCalendarPager({
    space,
    anchorIndex,
    pageWidth: pagerPageWidth(coordinator.viewportWidth),
    reduceMotion: reduceMotion !== false,
    scrollLocked: coordinator.scrollLocked,
    nativeScrollGesture: coordinator.nativeScrollGesture,
    trackNativeTouch: coordinator.trackNativeTouch,
    onSettled: (index) =>
      onDateCommitted(pageAnchor(space, index, displayZone)),
    onCenterChange: (center) => {
      onPageWindowChange?.(center)
      // Builds the next pages to enter the window a frame after the target
      // moves, so the next swipe mounts a page that is already presented.
      requestAnimationFrame(() => {
        presentPage(center - MOUNTED_PAGE_RADIUS - 1)
        presentPage(center + MOUNTED_PAGE_RADIUS + 1)
      })
    },
  })
  const { pageWidth } = slotSource
  // Memoized for the canvas's `memo`, even without the React Compiler.
  const pager = useMemo(
    () => ({ panGesture, pageWidth }),
    [panGesture, pageWidth],
  )
  const verticalScrollProps = useScrollLockProps(coordinator.scrollLocked)
  const committed = presentPage(settled)
  // The all-day overlay rests at the settled page's rows even when a distant jump or stacked
  // swipes leave it outside the mounted window.
  const liveAllDayRows = pageAllDayRows({
    presentation: committed,
    index: settled,
    committed: true,
  })
  // A distant jump or stacked swipes can evict the settled page's chunk
  // before the spring settles: it reloads with no all-day tiles. The overlay
  // keeps that page's last ready rows instead of collapsing and growing back.
  const settledPageKey = pageKey(space, settled)
  const [readyAllDayRows, setReadyAllDayRows] = useState({
    pageKey: settledPageKey,
    rows: committed.status === "ready" ? liveAllDayRows : 0,
  })
  if (
    committed.status === "ready" &&
    (readyAllDayRows.pageKey !== settledPageKey ||
      readyAllDayRows.rows !== liveAllDayRows)
  )
    setReadyAllDayRows({ pageKey: settledPageKey, rows: liveAllDayRows })
  const committedAllDayRows =
    committed.status === "loading" && readyAllDayRows.pageKey === settledPageKey
      ? readyAllDayRows.rows
      : liveAllDayRows
  const committedKey = committed.pageKey
  // A committed page has settled once it stopped moving and its read finished,
  // whether it succeeded or failed: an error page must not trap the adjustable
  // control, or a VoiceOver user could never page away from it.
  const pageSettled =
    (committed.status === "ready" || committed.status === "error") &&
    !moving &&
    committedKey === pageKey(space, anchorIndex)
  const contextReady = pageSettled && committed.status === "ready"
  const accessibleActionInFlight = useRef(false)
  useEffect(() => {
    if (pageSettled) accessibleActionInFlight.current = false
  }, [pageSettled, committedKey])

  const [chooser, setChooser] = useState<readonly ChooserTile[] | null>(null)
  const { registerTarget, rememberTarget, registerHeading, forgetFocus } =
    useCalendarFocusRestoration({
      committedKey,
      currentColumns: committed.columns,
      contextReady,
      pageSettled,
      routeFocused,
      pageTitleTarget,
      heading,
      onContextSettled,
      pixelsPerHour: coordinator.pixelsPerHour,
      scrollTo: coordinator.scrollToOffset,
    })

  const { isVerticalMovementOwned } = coordinator
  const isEventActivationBlocked = () => isVerticalMovementOwned() || isMoving()
  const onEventPress = (date: EventDate) => {
    if (isEventActivationBlocked()) return
    const eventPress = onEventActivated ?? ignore
    eventPress(date)
  }
  // Every page shares one stable handlers object that reaches the latest
  // closures through a ref: a pan start or a settle must not re-render the
  // five mounted pages and every tile in them. The state holds it, not the React
  // Compiler, so it is the same object on code that is not compiled too.
  const latestHandlers = useRef({
    onEventPress,
    isEventActivationBlocked,
    rememberTarget,
    registerTarget,
    isMoving,
  })
  useLayoutEffect(() => {
    latestHandlers.current = {
      onEventPress,
      isEventActivationBlocked,
      rememberTarget,
      registerTarget,
      isMoving,
    }
  })
  const [stableHandlers] = useState<PageEventHandlers>(() => ({
    onEventPress: (date) => latestHandlers.current.onEventPress(date),
    onEventFocused: (key, dateKey, targetPageKey) => {
      const latest = latestHandlers.current
      if (!latest.isMoving()) latest.rememberTarget(key, dateKey, targetPageKey)
    },
    onChooseConflict: setChooser,
    registerTarget: (key, dateKey, minute, node) =>
      latestHandlers.current.registerTarget(key, dateKey, minute, node),
    isEventActivationBlocked: () =>
      latestHandlers.current.isEventActivationBlocked(),
  }))
  const handlers = withProbe(stableHandlers, onProbeDiagnostic)
  useImperativeHandle(ref, () => ({
    requestZoom: coordinator.requestZoom,
    scrollToNow: coordinator.scrollToNow,
  }))

  const todayKey = dayKey(currentDate, displayZone)
  // Explicit full-day bounds and the settled scale — the helper's 07:00–21:00
  // defaults stay as they are for Home's mini timeline and the agenda.
  const nowIndicator = nowIndicatorPosition(currentDate, displayZone, {
    pixelsPerHour: initialPixelsPerHour,
    startMinute: FULL_DAY_START_MINUTE,
    endMinute: FULL_DAY_END_MINUTE,
  })
  const nowLabel = t("calendar.nowLabel", {
    time: formatClockTime(currentDate, locale, displayZone, uses24HourClock),
  })
  const pages = mountedIndexes.map((index) => {
    const presentation = presentPage(index)
    const isCommitted = index === settled
    const hasToday =
      nowIndicator.visible &&
      presentation.columns.some((column) => column.key === todayKey)
    return {
      presentation,
      index,
      committed: isCommitted,
      hasToday,
    }
  })

  const pageSlots = pages.map((page) => (
    <PagerSlot
      key={page.presentation.pageKey}
      source={slotSource}
      index={page.index}
    >
      <CalendarPage
        presentation={page.presentation}
        left={0}
        width={pageWidth}
        height={PAGE_CONTENT_HEIGHT}
        committed={page.committed}
        nowDateKey={page.hasToday ? todayKey : null}
        nowMinuteOfDay={page.hasToday ? coordinator.nowMinuteOfDay : 0}
        nowLabel={page.hasToday && page.committed ? nowLabel : undefined}
        pixelsPerHour={coordinator.pixelsPerHour}
        settledPixelsPerHour={initialPixelsPerHour}
        handlers={handlers}
        t={t}
      />
    </PagerSlot>
  ))

  const syncMeasuredShellWidth = useEffectEvent((width: number) => {
    coordinator.onShellWidthChange(width)
  })
  // Android Fabric can drop a secondary onLayout when SafeAreaView removes
  // landscape cutout insets after rotating back to portrait. Re-measure once
  // the window width or horizontal safe-area insets settle so 7 columns stay exact.
  useEffect(() => {
    if (Platform.OS !== "android") return
    const frame = requestAnimationFrame(() => {
      shellRef.current?.measure((_x, _y, width) => {
        if (width > 0) syncMeasuredShellWidth(width)
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [windowWidth, leftInset, rightInset])

  return (
    <View
      ref={shellRef}
      testID="owned-calendar-shell"
      collapsable={false}
      onLayout={({ nativeEvent }) =>
        coordinator.onShellWidthChange(nativeEvent.layout.width)
      }
      style={[styles.shell, { backgroundColor: theme.calendarChrome }]}
    >
      <OwnedCalendarDateHeader
        registerHeading={registerHeading}
        pages={pages}
        slotSource={slotSource}
        heading={heading}
        previousPageLabel={t(
          mode === "day"
            ? "calendar.previousDayLabel"
            : "calendar.previousWeekLabel",
        )}
        nextPageLabel={t(
          mode === "day" ? "calendar.nextDayLabel" : "calendar.nextWeekLabel",
        )}
        onAccessiblePageRequest={(direction) => {
          if (
            accessibleActionInFlight.current ||
            !pageSettled ||
            coordinator.scrollLocked.get() ||
            isMoving()
          )
            return
          accessibleActionInFlight.current = true
          // The user is on the adjustable control: paging must leave focus
          // there, not pull it back to an event or heading remembered earlier.
          forgetFocus()
          step(direction, reduceMotion === false)
        }}
        todayKey={todayKey}
        todayLabel={t("calendar.today")}
      />
      {/* Between the weekday strip and the timeline: the reading order, and
          a direct shell child so Android delivers its touches. */}
      <OwnedCalendarAllDayOverlay
        pages={pages}
        committedAllDayRows={committedAllDayRows}
        slotSource={slotSource}
        // The lane sits outside the canvas: the same movement guard as the
        // tiles, and a fresh activation owns focus restoration from here.
        onAllDayPress={(date) => {
          if (isEventActivationBlocked()) return
          forgetFocus()
          onEventPress(date)
        }}
        onAllDayOverflow={(tiles) => {
          if (isEventActivationBlocked()) return
          forgetFocus()
          setChooser(tiles)
        }}
      />
      {/* The slots context sits above every gesture detector: a slot change
          re-renders the pager's outlet alone, never the memoized canvas. */}
      <PagerSlotsContext value={pageSlots}>
        <GestureDetector gesture={coordinator.pinchGesture}>
          <OwnedCalendarCanvas
            locale={locale}
            uses24HourClock={uses24HourClock}
            initialVerticalOffset={mountVerticalOffset}
            scrollRef={coordinator.scrollRef}
            verticalScrollProps={verticalScrollProps}
            nativeScrollGesture={coordinator.nativeScrollGesture}
            onScroll={coordinator.onScroll}
            onScrollBeginDrag={coordinator.onScrollBeginDrag}
            onScrollEndDrag={coordinator.onScrollEndDrag}
            onViewportLayout={coordinator.onViewportLayout}
            onMomentumScrollBegin={coordinator.onMomentumScrollBegin}
            onMomentumScrollEnd={coordinator.settleVertical}
            pixelsPerHour={coordinator.pixelsPerHour}
            pager={pager}
          />
        </GestureDetector>
      </PagerSlotsContext>
      <EventChooser
        tiles={chooser}
        onChoose={(date) => {
          setChooser(null)
          onEventPress(date)
        }}
        onClose={() => setChooser(null)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
})
