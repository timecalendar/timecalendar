import type { ReactNode } from "react"
import {
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  type TextProps,
  View,
  type ViewStyle,
} from "react-native"

import {
  EventSurfaceContext,
  useEventSurfaceAppearance,
} from "@/design/event-surface/event-surface-context"
import { ThemedText, type ThemedTextType } from "@/design/text/themed-text"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import {
  MinTouchTarget,
  Radii,
  resolveEventAppearance,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

export type EventSurfacePlacement = "flow" | "absolute"

/**
 * The tile's inner padding: `regular` for a standalone tile, `compact` for a
 * small tile, `list` for a tile stacked in a list (the Agenda), which trims
 * its height and keeps a roomier side inset than `compact`.
 */
export type EventSurfaceDensity = "regular" | "compact" | "list"

export type EventSurfaceLayoutStyle = Pick<
  ViewStyle,
  | "top"
  | "left"
  | "right"
  | "bottom"
  | "width"
  | "height"
  | "flex"
  | "flexGrow"
  | "flexShrink"
  | "alignSelf"
  | "margin"
  | "marginTop"
  | "marginBottom"
  | "marginStart"
  | "marginEnd"
  | "marginLeft"
  | "marginRight"
  | "marginHorizontal"
  | "marginVertical"
>

export type EventSurfaceProps = {
  eventColor: string
  accessibilityLabel: string
  accessibilityHint?: string | undefined
  onPress: () => void
  // Opens the tile's actions menu where the menu has no native long-press
  // trigger of its own (Android; the iOS context menu owns its gesture).
  onLongPress?: (() => void) | undefined
  accessibilityActions?: AccessibilityActionInfo[] | undefined
  onAccessibilityAction?:
    | ((event: AccessibilityActionEvent) => void)
    | undefined
  placement?: EventSurfacePlacement
  density?: EventSurfaceDensity
  /** Vertical alignment of children inside a flow tile. Defaults to "center". */
  align?: "center" | "top"
  /** Draw the leading accent stripe. Defaults to true; pass false for calm stripeless tiles. */
  stripe?: boolean
  /** Soften finished/past events while preserving contrast. */
  dimmed?: boolean
  /** Leave the tile empty behind its text: the event does not take place. */
  hollow?: boolean
  testID?: string | undefined
  style?: StyleProp<EventSurfaceLayoutStyle>
  children: ReactNode
}

export const EVENT_STRIPE_WIDTH = 3
const OUTLINE_WIDTH = 2

const DENSITY_PADDING: Record<
  EventSurfaceDensity,
  { vertical: number; horizontal: number }
> = {
  regular: { vertical: Spacing.three, horizontal: Spacing.three },
  compact: { vertical: Spacing.two, horizontal: Spacing.two },
  list: { vertical: Spacing.two + Spacing.half, horizontal: Spacing.twoHalf },
}

export function EventSurface({
  eventColor,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  onLongPress,
  accessibilityActions,
  onAccessibilityAction,
  placement = "flow",
  density = "regular",
  align = "center",
  stripe = true,
  dimmed = false,
  hollow = false,
  testID,
  style,
  children,
}: EventSurfaceProps) {
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  const appearance = resolveEventAppearance({
    color: eventColor,
    scheme,
    increasedContrast,
  })
  const ios = Platform.OS === "ios"
  const padding = DENSITY_PADDING[density]

  return (
    <EventSurfaceContext.Provider value={appearance}>
      <Pressable
        testID={testID}
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={onAccessibilityAction}
        android_ripple={
          ios ? undefined : { color: theme.ripple, foreground: true }
        }
        style={({ pressed }) => [
          styles.base,
          placement === "flow"
            ? align === "top"
              ? styles.flowTop
              : styles.flow
            : styles.absolute,
          {
            backgroundColor: hollow ? theme.background : appearance.surface,
            paddingVertical: padding.vertical,
            paddingHorizontal: padding.horizontal,
            paddingStart:
              padding.horizontal + (stripe ? EVENT_STRIPE_WIDTH : 0),
          },
          appearance.increasedContrast
            ? { borderWidth: OUTLINE_WIDTH, borderColor: appearance.outline }
            : null,
          dimmed ? styles.dimmed : null,
          ios && pressed ? { opacity: StateOpacity.pressed } : null,
          style,
        ]}
      >
        {!appearance.increasedContrast && (
          <View
            testID={testID === undefined ? undefined : `${testID}-border`}
            pointerEvents="none"
            style={[
              styles.border,
              stripe ? styles.borderWithStripe : null,
              { borderColor: appearance.border },
            ]}
          />
        )}
        {/* A child, not borderLeftWidth: a leading border on rounded corners tapers into a curved rail. */}
        {stripe ? (
          <View
            testID={testID === undefined ? undefined : `${testID}-stripe`}
            pointerEvents="none"
            style={[styles.stripe, { backgroundColor: appearance.accent }]}
          />
        ) : null}
        {children}
      </Pressable>
    </EventSurfaceContext.Provider>
  )
}

export type EventSurfaceTextProps = Omit<
  TextProps,
  | "numberOfLines"
  | "ellipsizeMode"
  | "adjustsFontSizeToFit"
  | "minimumFontScale"
  | "accessible"
> & {
  type?: ThemedTextType
  numberOfLines: number
  ellipsizeMode?: Exclude<TextProps["ellipsizeMode"], "clip">
}

export function EventSurfaceText({ style, ...rest }: EventSurfaceTextProps) {
  const appearance = useEventSurfaceAppearance()
  if (appearance === undefined) {
    throw new Error("EventSurfaceText must be rendered inside an EventSurface")
  }
  return (
    <ThemedText
      {...rest}
      accessible={false}
      style={[style, { color: appearance.foreground }]}
    />
  )
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radii.medium,
    gap: Spacing.half,
    overflow: "hidden",
  },
  dimmed: { opacity: 0.72 },
  flow: {
    minHeight: MinTouchTarget,
    justifyContent: "center",
  },
  flowTop: {
    minHeight: MinTouchTarget,
    justifyContent: "flex-start",
  },
  absolute: {
    position: "absolute",
  },
  border: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: Radii.medium,
    borderWidth: 1,
  },
  borderWithStripe: {
    borderStartWidth: 0,
  },
  stripe: {
    position: "absolute",
    start: 0,
    top: 0,
    bottom: 0,
    width: EVENT_STRIPE_WIDTH,
  },
})
