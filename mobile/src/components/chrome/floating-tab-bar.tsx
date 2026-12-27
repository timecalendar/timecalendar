import { type RefObject, useEffect } from "react"
import {
  Image,
  type ImageSourcePropType,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

import { useResolvedScheme } from "@/components/chrome/compose-host"
import { FrostedSurface } from "@/components/chrome/frosted-surface"
import { haptics } from "@/design/haptics"
import { ThemedText } from "@/design/text/themed-text"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { Spacing, useTheme } from "@/theme"

// Android's tab bar: a frosted pill that floats over the page. A tap opens a
// tab; a finger can also slide along the bar and let go on one. Everything that
// moves is an opacity or a transform driven on the UI thread, so the highlight
// answers the finger while JavaScript is still building the page.

export type FloatingTab = {
  key: string
  label: string
  icon: { outline: ImageSourcePropType; filled: ImageSourcePropType }
  testID: string
}

export const FLOATING_TAB_BAR_HEIGHT = 64

const PAD = Spacing.one
const CELL_HEIGHT = FLOATING_TAB_BAR_HEIGHT - PAD * 2
const ICON_SIZE = 24
const EDGE = Spacing.three
// Wide enough for three thumbs, narrow enough to read as an object of its own.
const MAX_LANE = 420
const SIDE_ROOM = 74
/** The least a tab needs for its longest label at the largest text size. */
const MIN_CELL = 84
// Material caps the labels of its navigation bar at the same scale.
const LABEL_MAX_FONT_SCALE = 1.3
const HIGHLIGHT_OPACITY = { light: 0.09, dark: 0.14 }

const PRESSED_SCALE = 0.9
const GRABBED_GROWTH = 0.03
// `lead` runs ahead and `trail` catches up, so the highlight stretches while it
// travels.
const LEAD = { mass: 1, stiffness: 520, damping: 38 }
const TRAIL = { mass: 1, stiffness: 260, damping: 29 }
const GRAB = { mass: 1, stiffness: 500, damping: 30 }

const NONE = -1

export function floatingTabBarWidth(windowWidth: number, tabs: number): number {
  const lane = Math.min(windowWidth - EDGE * 2, MAX_LANE)
  return Math.max(lane - SIDE_ROOM, Math.min(lane, tabs * MIN_CELL + PAD * 2))
}

/** How much of the tab at `index` a highlight at `position` covers, 0 to 1. */
function share(position: number, index: number) {
  "worklet"
  return Math.max(0, 1 - Math.abs(position - index))
}

/** The outline icon and label, under their selected versions. */
function Tab({
  tab,
  index,
  active,
  width,
  lead,
  pressed,
  onSelect,
}: {
  tab: FloatingTab
  index: number
  active: boolean
  width: number
  lead: SharedValue<number>
  pressed: SharedValue<number>
  onSelect: () => void
}) {
  const off = useAnimatedStyle(() => ({
    opacity: 1 - share(lead.get(), index),
  }))
  const on = useAnimatedStyle(() => ({ opacity: share(lead.get(), index) }))
  const press = useAnimatedStyle(() => ({
    transform: [
      {
        scale: withSpring(pressed.get() === index ? PRESSED_SCALE : 1, GRAB),
      },
    ],
  }))
  return (
    <Animated.View
      accessible
      focusable
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: active }}
      // A finger goes through the gestures of the bar. TalkBack and a keyboard
      // click the view itself.
      onClick={onSelect}
      testID={tab.testID}
      style={[styles.cell, { width }, press]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.face, off]}>
        <Face label={tab.label} icon={tab.icon.outline} color="text" />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.face, on]}>
        <Face label={tab.label} icon={tab.icon.filled} color="onPrimarySoft" />
      </Animated.View>
    </Animated.View>
  )
}

function Face({
  label,
  icon,
  color,
}: {
  label: string
  icon: ImageSourcePropType
  color: "text" | "onPrimarySoft"
}) {
  const theme = useTheme()
  return (
    <>
      <Image
        source={icon}
        fadeDuration={0}
        style={[styles.icon, { tintColor: theme[color] }]}
      />
      <ThemedText
        type="caption"
        themeColor={color}
        numberOfLines={1}
        maxFontSizeMultiplier={LABEL_MAX_FONT_SCALE}
      >
        {label}
      </ThemedText>
    </>
  )
}

export function FloatingTabBar({
  tabs,
  activeIndex,
  onSelect,
  blurTarget,
  bottom,
}: {
  tabs: readonly FloatingTab[]
  activeIndex: number
  onSelect: (index: number) => void
  blurTarget: RefObject<View | null>
  /** From the bottom of the screen to the bar. */
  bottom: number
}) {
  const theme = useTheme()
  const scheme = useResolvedScheme()
  const reduced = useReducedMotion() !== false
  const { width: windowWidth } = useWindowDimensions()
  const width = floatingTabBarWidth(windowWidth, tabs.length)
  const cell = (width - PAD * 2) / tabs.length
  const last = tabs.length - 1

  const lead = useSharedValue(activeIndex)
  const trail = useSharedValue(activeIndex)
  const pressed = useSharedValue(NONE)
  const grabbed = useSharedValue(0)
  /** The tab under a sliding finger. */
  const over = useSharedValue(activeIndex)
  /** The tab the finger asked for, until its page is there. */
  const asked = useSharedValue(NONE)

  const moveTo = (index: number) => {
    "worklet"
    lead.set(reduced ? index : withSpring(index, LEAD))
    trail.set(reduced ? index : withSpring(index, TRAIL))
  }
  const positionAt = (x: number) => {
    "worklet"
    return Math.min(last, Math.max(0, (x - PAD) / cell - 0.5))
  }

  const select = (index: number) => {
    // The open tab again: no page is coming that would settle the request.
    if (index === activeIndex) asked.set(NONE)
    onSelect(index)
  }
  const choose = (index: number) => {
    "worklet"
    asked.set(index)
    moveTo(index)
    scheduleOnRN(select, index)
  }

  // The page changed, from the bar or without it (a link, the back gesture).
  // After two quick taps, the page of the first one must not pull the highlight
  // back from the second.
  useEffect(() => {
    const wanted = asked.get()
    if (wanted !== NONE && wanted !== activeIndex) return
    asked.set(NONE)
    lead.set(reduced ? activeIndex : withSpring(activeIndex, LEAD))
    trail.set(reduced ? activeIndex : withSpring(activeIndex, TRAIL))
  }, [activeIndex, asked, lead, reduced, trail])

  const tap = Gesture.Tap()
    .withTestId("floating-tab-bar-tap")
    // A slow press still opens the tab.
    .maxDuration(10_000)
    .onBegin((event) => {
      pressed.set(Math.round(positionAt(event.x)))
    })
    .onEnd((event, success) => {
      if (success) choose(Math.round(positionAt(event.x)))
    })
    .onFinalize(() => {
      pressed.set(NONE)
    })
  const slide = Gesture.Pan()
    .withTestId("floating-tab-bar-slide")
    .activeOffsetX([-Spacing.two, Spacing.two])
    .failOffsetY([-Spacing.four, Spacing.four])
    .onStart(() => {
      over.set(Math.round(lead.get()))
      if (!reduced) grabbed.set(withSpring(1, GRAB))
    })
    .onUpdate((event) => {
      const position = positionAt(event.x)
      const next = Math.round(position)
      moveTo(reduced ? next : position)
      if (next === over.get()) return
      over.set(next)
      scheduleOnRN(haptics.segmentTick)
    })
    .onEnd((_event, success) => {
      if (success && over.get() !== activeIndex) choose(over.get())
      else moveTo(activeIndex)
    })
    .onFinalize(() => {
      grabbed.set(reduced ? 0 : withSpring(0, GRAB))
    })

  const within = (position: number) => {
    "worklet"
    return Math.min(last, Math.max(0, position))
  }
  const head = useAnimatedStyle(() => ({
    transform: [{ translateX: within(lead.get()) * cell }],
  }))
  const tail = useAnimatedStyle(() => ({
    transform: [{ translateX: within(trail.get()) * cell }],
  }))
  const bridge = useAnimatedStyle(() => {
    const from = within(lead.get())
    const to = within(trail.get())
    return {
      transform: [
        { translateX: (Math.min(from, to) + 0.5) * cell },
        { scaleX: Math.abs(from - to) },
      ],
    }
  })
  const lifted = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + grabbed.get() * GRABBED_GROWTH }],
  }))
  const highlight = [
    styles.highlight,
    { width: cell, backgroundColor: theme.text },
  ]

  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom }]}>
      <GestureDetector gesture={Gesture.Race(slide, tap)}>
        <Animated.View
          collapsable={false}
          testID="floating-tab-bar"
          style={lifted}
        >
          <FrostedSurface
            blurTarget={blurTarget}
            width={width}
            height={FLOATING_TAB_BAR_HEIGHT}
          >
            {/* Three opaque shapes that read as one, under one opacity. */}
            <View
              pointerEvents="none"
              needsOffscreenAlphaCompositing
              style={[
                StyleSheet.absoluteFill,
                { opacity: HIGHLIGHT_OPACITY[scheme] },
              ]}
            >
              <Animated.View style={[highlight, tail]} />
              <Animated.View style={[highlight, styles.bridge, bridge]} />
              <Animated.View style={[highlight, head]} />
            </View>
            <View accessibilityRole="tablist" style={styles.row}>
              {tabs.map((tab, index) => (
                <Tab
                  key={tab.key}
                  tab={tab}
                  index={index}
                  active={index === activeIndex}
                  width={cell}
                  lead={lead}
                  pressed={pressed}
                  onSelect={() => select(index)}
                />
              ))}
            </View>
          </FrostedSurface>
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  row: { flexDirection: "row", padding: PAD },
  cell: { height: CELL_HEIGHT },
  face: { alignItems: "center", justifyContent: "center", gap: Spacing.half },
  icon: { width: ICON_SIZE, height: ICON_SIZE },
  highlight: {
    position: "absolute",
    left: PAD,
    top: PAD,
    height: CELL_HEIGHT,
    borderRadius: CELL_HEIGHT / 2,
  },
  bridge: { borderRadius: 0, transformOrigin: "left" },
})
