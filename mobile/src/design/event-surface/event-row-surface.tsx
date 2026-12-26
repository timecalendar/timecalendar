import { createContext, type ReactNode, useContext } from "react"
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native"

import { ColorDot } from "@/design/color-dot/color-dot"
import { EventSurfaceContext } from "@/design/event-surface/event-surface-context"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import { type EventAppearance, Radii, resolveEventAppearance } from "@/theme"

// An agenda row's event color, for rows drawn on the page canvas instead of in
// an EventSurface tile: the accent bar beside the row's text and, on the one
// row the screen puts in focus, the event's surface tint. The tint provides
// the EventSurface context, so text and checklist rings inside it take the
// event's tuned foreground (WCAG AA against the tint); an untinted row keeps
// the theme's text colors.

export const EVENT_ACCENT_BAR_WIDTH = 3
// Beside whole cards the thin bar is lost.
const LARGE_BAR_WIDTH = 6

// The unfilled share of a progress bar, and a canceled event's whole bar: the
// accent still names the course but reads as secondary.
const MUTED_BAR_OPACITY = 0.3

// A hollow bar's stroke: a third of the bar, so its empty core still shows.
const OUTLINE_BAR_BORDER = 1

/**
 * The corner radius a row takes inside a padded card: the card's radius less
 * its padding, so the focus tint's corners run concentric with the card's.
 * Unset, rows keep `Radii.large`.
 */
export const EventRowRadiusContext = createContext<number | undefined>(
  undefined,
)

const AccentContext = createContext<Readonly<EventAppearance> | undefined>(
  undefined,
)

export type EventRowSurfaceLayoutStyle = Pick<
  ViewStyle,
  | "flexDirection"
  | "alignItems"
  | "gap"
  | "columnGap"
  | "rowGap"
  | "padding"
  | "paddingHorizontal"
  | "paddingVertical"
  | "paddingTop"
  | "paddingBottom"
  | "paddingStart"
  | "paddingEnd"
  | "margin"
  | "marginHorizontal"
  | "marginVertical"
  | "marginTop"
  | "marginBottom"
  | "minHeight"
>

export type EventRowSurfaceProps = {
  eventColor: string
  /** Fills the row with the event's surface tint (the row in focus). */
  tinted?: boolean
  /** Draws a 1px hairline border tuned to the event's surface. */
  bordered?: boolean
  testID?: string | undefined
  style?: StyleProp<EventRowSurfaceLayoutStyle>
  children: ReactNode
}

export function EventRowSurface({
  eventColor,
  tinted = false,
  bordered = false,
  testID,
  style,
  children,
}: EventRowSurfaceProps) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  const radius = useContext(EventRowRadiusContext)
  const appearance = resolveEventAppearance({
    color: eventColor,
    scheme,
    increasedContrast,
  })
  return (
    <AccentContext.Provider value={appearance}>
      <EventSurfaceContext.Provider value={tinted ? appearance : undefined}>
        <View
          testID={testID}
          style={[
            styles.row,
            style,
            radius === undefined ? null : { borderRadius: radius },
            tinted ? { backgroundColor: appearance.surface } : null,
            bordered
              ? {
                  borderWidth: 1,
                  borderColor: appearance.increasedContrast
                    ? appearance.outline
                    : appearance.border,
                }
              : null,
          ]}
        >
          {children}
        </View>
      </EventSurfaceContext.Provider>
    </AccentContext.Provider>
  )
}

/** A quiet static course-color dot for use inside an EventRowSurface. */
export function EventAccentDot({ testID }: { testID?: string | undefined }) {
  const appearance = useContext(AccentContext)
  if (appearance === undefined) {
    throw new Error("EventAccentDot must be rendered inside an EventRowSurface")
  }
  return (
    <ColorDot
      color={appearance.accent}
      size="small"
      {...(testID === undefined ? {} : { testID })}
    />
  )
}

export type EventAccentBarProps = {
  /** The elapsed share (0–1) of an event in progress, filled from the top. */
  progress?: number | undefined
  /** A canceled event: the bar keeps its course color, muted. */
  muted?: boolean | undefined
  /**
   * `outline` draws the bar hollow (the accent as its border), so a personal
   * event reads apart from a synced class at a glance; `solid` by default.
   */
  variant?: "solid" | "outline" | undefined
  /** `large` stands beside whole cards, in the form of one event. */
  size?: "regular" | "large" | undefined
  testID?: string | undefined
}

export function EventAccentBar({
  progress,
  muted = false,
  variant = "solid",
  size = "regular",
  testID,
}: EventAccentBarProps) {
  const appearance = useContext(AccentContext)
  if (appearance === undefined) {
    throw new Error("EventAccentBar must be rendered inside an EventRowSurface")
  }
  const accent = { backgroundColor: appearance.accent }
  const outline =
    variant === "outline"
      ? [styles.outline, { borderColor: appearance.accent }]
      : null
  const bar = [styles.bar, size === "large" && styles.largeBar]
  if (progress === undefined) {
    return (
      <View
        testID={testID}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[bar, outline ?? accent, muted && styles.muted]}
      />
    )
  }
  const filled = Math.min(1, Math.max(0, progress))
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[bar, outline]}
    >
      {/* A hollow bar keeps its unfilled share empty. */}
      {outline === null ? (
        <View style={[StyleSheet.absoluteFill, accent, styles.muted]} />
      ) : null}
      <View
        testID={testID === undefined ? undefined : `${testID}-fill`}
        style={[styles.fill, accent, { height: `${filled * 100}%` as const }]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  // Untinted rows keep the shape too, so a pressed state or ripple fills
  // the same rounded rect the tint would.
  row: {
    borderRadius: Radii.large,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  bar: {
    width: EVENT_ACCENT_BAR_WIDTH,
    alignSelf: "stretch",
    borderRadius: Radii.pill,
    overflow: "hidden",
  },
  largeBar: { width: LARGE_BAR_WIDTH },
  outline: { borderWidth: OUTLINE_BAR_BORDER },
  muted: { opacity: MUTED_BAR_OPACITY },
  fill: { position: "absolute", top: 0, start: 0, end: 0 },
})
