import type { ReactNode } from "react"
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  StyleSheet,
  View,
} from "react-native"
import { GestureDetector, type GestureType } from "react-native-gesture-handler"
import Animated, {
  type AnimatedRef,
  type ScrollHandlerProcessed,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated"

import { ThemedText } from "@/design"
import {
  type AppLocale,
  formatHourStartLabel,
  fullDayMajorMinutes,
  fullDayMinorMinutes,
  HOURS_COLUMN_WIDTH,
} from "@/features/calendar/data"
import { Layout, useTheme } from "@/theme"

import {
  dayRowHeight,
  PAGE_CONTENT_HEIGHT,
  type ScrollLockProps,
  useMinutePositionStyle,
} from "./owned-calendar-geometry"

const MAJOR_MINUTES = fullDayMajorMinutes()
const MINOR_MINUTES = fullDayMinorMinutes()
const HOURS = Array.from({ length: 23 }, (_, index) => index + 1)
const IS_IOS = Platform.OS === "ios"

export type HorizontalPager = {
  spaceKey: string
  panGesture: GestureType
  pageWidth: number
}

export function OwnedCalendarCanvas({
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
  children,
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
  children: ReactNode
}) {
  const theme = useTheme()
  const fullDayRowStyle = useAnimatedStyle(() => ({
    height: dayRowHeight(pixelsPerHour.get()),
  }))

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
        contentOffset={IS_IOS ? { x: 0, y: initialVerticalOffset } : undefined}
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
          style={[
            styles.fullDayRow,
            { borderColor: theme.separator },
            fullDayRowStyle,
          ]}
          collapsable={false}
        >
          <HourGutter
            locale={locale}
            uses24HourClock={uses24HourClock}
            pixelsPerHour={pixelsPerHour}
          />
          <HourLines
            pixelsPerHour={pixelsPerHour}
            background={theme.backgroundElement}
            color={theme.separator}
          />
          {pager.pageWidth > 0 && (
            <PagerViewport key={pager.spaceKey} pager={pager}>
              {children}
            </PagerViewport>
          )}
        </Animated.View>
        {Platform.OS === "android" && (
          // Android's FAB floats over the canvas: a seamless clearance footer
          // keeps late evening scrollable out from under it without exposing
          // an unstyled strip below midnight.
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.fabClearanceRow,
              { backgroundColor: theme.backgroundElement },
            ]}
          >
            <View
              style={[
                styles.fabClearanceGutter,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.separator,
                },
              ]}
            />
          </View>
        )}
      </Animated.ScrollView>
    </GestureDetector>
  )
}

/** The pager's viewport: clips the recycled slots and owns the horizontal pan. */
function PagerViewport({
  pager,
  children,
}: {
  pager: HorizontalPager
  children: ReactNode
}) {
  return (
    <GestureDetector gesture={pager.panGesture}>
      <Animated.View
        testID="owned-calendar-pager"
        collapsable={false}
        accessible={false}
        style={[styles.pager, { width: pager.pageWidth }]}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  )
}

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
  return (
    <View
      testID="owned-calendar-hour-gutter"
      style={[styles.gutter, { borderColor: theme.separator }]}
      pointerEvents="none"
    >
      <View
        testID="owned-calendar-hour-gutter-labels"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        {HOURS.map((hour) => (
          <HourLabel
            key={hour}
            hour={hour}
            label={formatHourStartLabel(hour, locale, uses24HourClock)}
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
  pixelsPerHour,
}: {
  hour: number
  label: string
  pixelsPerHour: SharedValue<number>
}) {
  const positionStyle = useMinutePositionStyle(hour * 60, pixelsPerHour, -6.5)
  return (
    <Animated.View style={[styles.hourLabel, positionStyle]}>
      <ThemedText
        type="captionSmall"
        themeColor="textSecondary"
        testID={`owned-calendar-hour-label-${hour}`}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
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
    height: Layout.fabClearance,
    flexDirection: "row",
  },
  fabClearanceGutter: {
    width: HOURS_COLUMN_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  fullDayRow: { overflow: "hidden", borderTopWidth: StyleSheet.hairlineWidth },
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
