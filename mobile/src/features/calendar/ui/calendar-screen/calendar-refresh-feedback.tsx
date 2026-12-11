import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native"
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"

import { GlassSurface, TabBarOverlay } from "@/components/chrome"
import { Icon, ThemedText } from "@/design"
import { useAppActive } from "@/hooks/use-app-active"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { IconSize, Motion, Radii, Spacing, useTheme } from "@/theme"

const BAR_HEIGHT = 3
const SWEEP_DURATION_MS = 1100
const SEGMENT_WIDTH_RATIO = 0.36
const MIN_SEGMENT_WIDTH = 48

/**
 * Slim indeterminate hairline progress bar pinned at the top edge of the Day
 * and Week calendar container. Positioned absolutely with `pointerEvents="none"`
 * so it causes zero layout shift and never blocks timetable interactions.
 *
 * Under Reduce Motion (or while the setting is still loading), renders a calm
 * static hairline instead of sweeping.
 */
export function CalendarRefreshBar({
  active,
  paused = false,
}: {
  active: boolean
  paused?: boolean
}) {
  if (!active) return null
  return <CalendarRefreshBarTrack paused={paused} />
}

function CalendarRefreshBarTrack({ paused }: { paused: boolean }) {
  const { t } = useTranslation()
  const theme = useTheme()
  const appActive = useAppActive()
  const { width: windowWidth } = useWindowDimensions()
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null)
  const trackWidth = measuredWidth ?? windowWidth
  const segmentWidth = Math.max(
    MIN_SEGMENT_WIDTH,
    Math.round(trackWidth * SEGMENT_WIDTH_RATIO),
  )
  const reduceMotion = useReducedMotion()
  const animate = !paused && appActive && reduceMotion === false
  const progress = useSharedValue(0)

  useEffect(() => {
    if (!animate) {
      cancelAnimation(progress)
      progress.set(0)
      return undefined
    }
    progress.set(0)
    progress.set(
      withRepeat(
        withTiming(1, {
          duration: SWEEP_DURATION_MS,
          easing: Easing.inOut(Easing.cubic),
        }),
        -1,
        false,
      ),
    )
    return () => cancelAnimation(progress)
  }, [animate, progress])

  const indicatorStyle = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateX:
            -segmentWidth + progress.get() * (trackWidth + segmentWidth),
        },
      ],
    }),
    [segmentWidth, trackWidth],
  )

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width
    if (nextWidth > 0 && nextWidth !== measuredWidth) {
      setMeasuredWidth(nextWidth)
    }
  }

  return (
    <Animated.View
      testID="calendar-refresh-bar"
      entering={FadeIn.duration(Motion.fast).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(Motion.fast).reduceMotion(ReduceMotion.System)}
      pointerEvents="none"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("calendar.sync.refreshingLabel")}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion={Platform.OS === "android" ? "polite" : undefined}
      onLayout={handleLayout}
      style={[styles.barTrack, { backgroundColor: theme.primarySoft }]}
    >
      {animate ? (
        <Animated.View
          testID="calendar-refresh-bar-indicator"
          style={[
            styles.barIndicator,
            {
              width: segmentWidth,
              backgroundColor: theme.primary,
            },
            indicatorStyle,
          ]}
        />
      ) : (
        <View
          testID="calendar-refresh-bar-static"
          style={[styles.barStatic, { backgroundColor: theme.primary }]}
        />
      )}
    </Animated.View>
  )
}

/**
 * Brief floating confirmation pill shown after a user-initiated manual refresh
 * succeeds. Floats above the tab bar (and clear of the Android FAB) without
 * blocking touches on the timetable below.
 */
export function CalendarRefreshUpdatedPill({
  noticeKey,
}: {
  noticeKey: number | null
}) {
  if (noticeKey === null) return null
  return (
    <TabBarOverlay
      reservesFloatingAction
      testID="calendar-refresh-updated-lane"
    >
      <CalendarRefreshUpdatedPillContent noticeKey={noticeKey} />
    </TabBarOverlay>
  )
}

function CalendarRefreshUpdatedPillContent({
  noticeKey,
}: {
  noticeKey: number
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const message = t("calendar.sync.updated")
  const ios = Platform.OS === "ios"
  // Spoken once per completed manual refresh on VoiceOver; TalkBack reads the
  // polite live region.
  useErrorAnnouncement(message, {
    key: `calendar-refresh-updated-${noticeKey}`,
  })
  return (
    <Animated.View
      testID="calendar-refresh-updated"
      entering={FadeInDown.duration(Motion.base).reduceMotion(
        ReduceMotion.System,
      )}
      exiting={FadeOutDown.duration(Motion.fast).reduceMotion(
        ReduceMotion.System,
      )}
      pointerEvents="none"
      style={styles.pillSlot}
    >
      <GlassSurface
        style={[
          styles.pillSurface,
          ios ? null : { backgroundColor: theme.backgroundElement },
        ]}
      >
        <View
          accessible
          accessibilityRole="text"
          accessibilityLabel={message}
          accessibilityLiveRegion={ios ? undefined : "polite"}
          style={styles.pillRow}
          testID="calendar-refresh-updated-content"
        >
          <Icon
            ios="checkmark.circle.fill"
            android="check_circle"
            size={IconSize.medium}
            color={theme.positive}
            scaling="fixed"
          />
          <ThemedText type="label" numberOfLines={2} style={styles.pillLabel}>
            {message}
          </ThemedText>
        </View>
      </GlassSurface>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  barTrack: {
    position: "absolute",
    top: 0,
    start: 0,
    end: 0,
    height: BAR_HEIGHT,
    overflow: "hidden",
    zIndex: 10,
  },
  barIndicator: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
  },
  barStatic: {
    width: "100%",
    height: BAR_HEIGHT,
  },
  pillSlot: {
    alignSelf: "center",
    maxWidth: "100%",
    paddingHorizontal: Spacing.four,
  },
  pillSurface: {
    borderRadius: Radii.pill,
    borderCurve: "continuous",
  },
  pillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  pillLabel: {
    flexShrink: 1,
  },
})
