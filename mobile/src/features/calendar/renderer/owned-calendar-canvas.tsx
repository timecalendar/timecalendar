import { memo, use, useState } from "react"
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native"
import { GestureDetector, type GestureType } from "react-native-gesture-handler"
import Animated, {
  type AnimatedRef,
  type ScrollHandlerProcessed,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated"

import { useFloatingTabBarCover } from "@/components/chrome"
import { ThemedText } from "@/design"
import {
  type AppLocale,
  formatHourStartLabel,
  fullDayMajorMinutes,
  fullDayMinorMinutes,
  HOURS_COLUMN_WIDTH,
} from "@/features/calendar/data"
import { TypeRamp, useTheme } from "@/theme"

import {
  dayRowHeight,
  PAGE_CONTENT_HEIGHT,
  type ScrollLockProps,
  useMinutePositionStyle,
} from "./owned-calendar-geometry"
import { PagerSlotsContext } from "./owned-calendar-pager-slot"
import { SCROLL_CONTENT_BOTTOM_CLEARANCE } from "./owned-calendar-zoom"
import { cappedLineHeight } from "./tile-text"

// `00:00` is drawn once, by the date header's bottom border across both the
// gutter and the grid; `24:00` stays inside the day row's closing hairline.
const MAJOR_MINUTES = fullDayMajorMinutes().filter((minute) => minute !== 0)
const MINOR_MINUTES = fullDayMinorMinutes()
const HOURS = Array.from({ length: 23 }, (_, index) => index + 1)
const HOUR_LABEL_MAX_FONT_SCALE = 1.2
const HOUR_LABEL_LINE_HEIGHT = Number(TypeRamp.captionSmall.style.lineHeight)
const IS_IOS = Platform.OS === "ios"

export type HorizontalPager = {
  panGesture: GestureType
  pageWidth: number
}

/**
 * The vertical canvas. Memoized, and its pages arrive through
 * `PagerSlotsContext` rather than as children: a pan start or a settle
 * re-renders only the slots outlet, never this tree, so RNGH never updates the
 * pinch or native-scroll recognizers mid-swipe.
 */
export const OwnedCalendarCanvas = memo(function OwnedCalendarCanvas({
  locale,
  uses24HourClock,
  initialVerticalOffset,
  scrollRef,
  verticalScrollProps,
  nativeScrollGesture,
  onScroll,
  onScrollBeginDrag,
  onScrollEndDrag,
  onViewportLayout,
  onMomentumScrollBegin,
  onMomentumScrollEnd,
  pixelsPerHour,
  pager,
}: {
  locale: AppLocale
  uses24HourClock: boolean | null
  initialVerticalOffset: number
  scrollRef: AnimatedRef<Animated.ScrollView>
  verticalScrollProps: ScrollLockProps
  nativeScrollGesture: GestureType
  onScroll: ScrollHandlerProcessed<Record<string, unknown>>
  onScrollBeginDrag: () => void
  onScrollEndDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
  onViewportLayout: (event: LayoutChangeEvent) => void
  onMomentumScrollBegin: () => void
  onMomentumScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
  pixelsPerHour: SharedValue<number>
  pager: HorizontalPager
}) {
  const theme = useTheme()
  const tabBarCover = useFloatingTabBarCover()
  const fullDayRowStyle = useAnimatedStyle(() => ({
    height: dayRowHeight(pixelsPerHour.get()),
  }))
  // Mount-only: Fabric re-applies a changed `contentOffset` prop, which would
  // rewind an active scroll or a second pinch after a zoom settles.
  const [initialContentOffset] = useState(() =>
    IS_IOS ? { x: 0, y: initialVerticalOffset } : undefined,
  )

  return (
    <GestureDetector gesture={nativeScrollGesture}>
      <Animated.ScrollView
        ref={scrollRef}
        animatedProps={verticalScrollProps}
        testID="owned-calendar-canvas"
        collapsable={false}
        style={styles.viewport}
        contentContainerStyle={styles.scrollContent}
        contentInsetAdjustmentBehavior="automatic"
        // Programmatic offsets are bounded against live geometry; iOS can still
        // have the previous frame's content height when a pinch scroll arrives.
        scrollToOverflowEnabled={IS_IOS}
        // Android re-applies a `contentOffset` prop whenever the view's props
        // are re-sent, which the animated `scrollEnabled` does on every pinch.
        // There the first viewport measurement seeks instead.
        contentOffset={initialContentOffset}
        scrollsToTop={false}
        removeClippedSubviews={false}
        directionalLockEnabled
        scrollEventThrottle={16}
        onLayout={onViewportLayout}
        onScroll={onScroll}
        onScrollBeginDrag={onScrollBeginDrag}
        onScrollEndDrag={onScrollEndDrag}
        onMomentumScrollBegin={onMomentumScrollBegin}
        onMomentumScrollEnd={onMomentumScrollEnd}
        accessible={false}
      >
        <Animated.View
          testID="owned-calendar-day"
          style={[styles.fullDayRow, fullDayRowStyle]}
          collapsable={false}
        >
          <HourGutter
            locale={locale}
            uses24HourClock={uses24HourClock}
            pixelsPerHour={pixelsPerHour}
          />
          <HourLines
            pixelsPerHour={pixelsPerHour}
            background={theme.calendarCanvas}
            color={theme.calendarGridLine}
          />
          {/* Not keyed by space: remounting the pan's detector on Week ↔ Day
              would drop a touch in flight without its finalize. The slots
              are keyed by page key, which carries the space. */}
          {pager.pageWidth > 0 && (
            <PagerViewport
              panGesture={pager.panGesture}
              pageWidth={pager.pageWidth}
            />
          )}
        </Animated.View>
        {Platform.OS === "android" && (
          // Android's FAB and tab bar float over the canvas: a seamless clearance footer
          // keeps late evening scrollable out from under it without exposing
          // an unstyled strip below midnight.
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.fabClearanceRow,
              {
                height: SCROLL_CONTENT_BOTTOM_CLEARANCE + tabBarCover,
                backgroundColor: theme.calendarCanvas,
              },
            ]}
          >
            <View
              style={[
                styles.fabClearanceGutter,
                {
                  backgroundColor: theme.calendarChrome,
                  borderColor: theme.calendarGridLine,
                },
              ]}
            />
          </View>
        )}
      </Animated.ScrollView>
    </GestureDetector>
  )
})

function PagerSlotsOutlet() {
  return use(PagerSlotsContext)
}

/** The pager's viewport: clips the recycled slots and owns the horizontal pan. */
const PagerViewport = memo(function PagerViewport({
  panGesture,
  pageWidth,
}: {
  panGesture: GestureType
  pageWidth: number
}) {
  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        testID="owned-calendar-pager"
        collapsable={false}
        accessible={false}
        style={[styles.pager, { width: pageWidth }]}
      >
        <PagerSlotsOutlet />
      </Animated.View>
    </GestureDetector>
  )
})

function HourGutter({
  locale,
  uses24HourClock,
  pixelsPerHour,
}: {
  locale: AppLocale
  uses24HourClock: boolean | null
  pixelsPerHour: SharedValue<number>
}) {
  const theme = useTheme()
  const { fontScale } = useWindowDimensions()
  return (
    <View
      testID="owned-calendar-hour-gutter"
      style={[
        styles.gutter,
        {
          backgroundColor: theme.calendarChrome,
          borderColor: theme.calendarGridLine,
        },
      ]}
      pointerEvents="none"
    >
      <View
        testID="owned-calendar-hour-gutter-labels"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        {HOURS.map((hour) => (
          <HourLabel
            key={hour}
            hour={hour}
            label={formatHourStartLabel(hour, locale, uses24HourClock)}
            fontScale={fontScale}
            pixelsPerHour={pixelsPerHour}
          />
        ))}
      </View>
    </View>
  )
}

function HourLabel({
  hour,
  label,
  fontScale,
  pixelsPerHour,
}: {
  hour: number
  label: string
  fontScale: number
  pixelsPerHour: SharedValue<number>
}) {
  // The middle of the line stands on the hour, at each text size.
  const drawnLineHeight =
    HOUR_LABEL_LINE_HEIGHT * Math.min(fontScale, HOUR_LABEL_MAX_FONT_SCALE)
  const positionStyle = useMinutePositionStyle(
    hour * 60,
    pixelsPerHour,
    -drawnLineHeight / 2,
  )
  return (
    <Animated.View style={[styles.hourLabel, positionStyle]}>
      <ThemedText
        type="captionSmall"
        themeColor="calendarWeekday"
        testID={`owned-calendar-hour-label-${hour}`}
        accessible={false}
        numberOfLines={1}
        maxFontSizeMultiplier={HOUR_LABEL_MAX_FONT_SCALE}
        style={[
          styles.hourLabelText,
          {
            lineHeight: cappedLineHeight(
              HOUR_LABEL_LINE_HEIGHT,
              fontScale,
              HOUR_LABEL_MAX_FONT_SCALE,
            ),
          },
        ]}
      >
        {label}
      </ThemedText>
    </Animated.View>
  )
}

/** One hour-line layer shared by every page, behind the transparent pages. */
// It spans the viewport rather than the measured page width, so the grid is
// already drawn while the pager waits for its first layout and placement.
function HourLines({
  pixelsPerHour,
  background,
  color,
}: {
  pixelsPerHour: SharedValue<number>
  background: string
  color: string
}) {
  return (
    <View
      testID="owned-calendar-hour-lines"
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.hourLines, { backgroundColor: background }]}
    >
      {MINOR_MINUTES.map((minute) => (
        <GridLine
          key={`minor-${minute}`}
          testID={`owned-calendar-minor-${minute}`}
          minute={minute}
          pixelsPerHour={pixelsPerHour}
          color={color}
          minor
        />
      ))}
      {MAJOR_MINUTES.map((minute) => (
        <GridLine
          key={`major-${minute}`}
          testID={`owned-calendar-major-${minute}`}
          minute={minute}
          pixelsPerHour={pixelsPerHour}
          color={color}
        />
      ))}
    </View>
  )
}

function GridLine({
  testID,
  minute,
  pixelsPerHour,
  color,
  minor = false,
}: {
  testID: string
  minute: number
  pixelsPerHour: SharedValue<number>
  color: string
  minor?: boolean
}) {
  const positionStyle = useMinutePositionStyle(minute, pixelsPerHour)
  return (
    <Animated.View
      testID={testID}
      style={[
        styles.gridLine,
        minor && styles.minorLine,
        { backgroundColor: color },
        positionStyle,
      ]}
    />
  )
}

const styles = StyleSheet.create({
  viewport: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  fabClearanceRow: {
    flexDirection: "row",
  },
  fabClearanceGutter: {
    width: HOURS_COLUMN_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  fullDayRow: { overflow: "hidden" },
  gutter: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    width: HOURS_COLUMN_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  hourLabel: {
    position: "absolute",
    top: 0,
    right: 6,
  },
  hourLabelText: { includeFontPadding: false },
  hourLines: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: HOURS_COLUMN_WIDTH,
  },
  gridLine: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  minorLine: { opacity: 0.5 },
  pager: {
    position: "absolute",
    top: 0,
    left: HOURS_COLUMN_WIDTH,
    height: PAGE_CONTENT_HEIGHT,
    overflow: "hidden",
  },
})
