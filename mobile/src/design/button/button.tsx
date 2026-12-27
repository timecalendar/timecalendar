import type { SFSymbol } from "expo-symbols"
import type { ReactElement } from "react"
import {
  ActivityIndicator,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import { Icon, type MaterialGlyph } from "@/design/icon/icon"
import { ThemedText } from "@/design/text/themed-text"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  type ThemeColor,
  useDestructiveTextColor,
  useTheme,
} from "@/theme"

export type ButtonVariant =
  | "filled"
  | "tonal"
  | "outlined"
  | "text"
  | "destructive"

export type ButtonSize = "small" | "medium" | "large"

/** `capsule` fully rounds the ends, for a compact CTA on a floating card. */
export type ButtonShape = "rounded" | "capsule"

export type ButtonIcon = { ios: SFSymbol; android: MaterialGlyph }

/** Opens the service of another company: its colours and its logo, not ours. */
export type ButtonBrand = {
  background: string
  border: string
  text: string
  logo: ReactElement
}

export type ButtonLayoutStyle = Pick<
  ViewStyle,
  | "alignSelf"
  | "flex"
  | "flexGrow"
  | "flexShrink"
  | "flexBasis"
  | "width"
  | "minWidth"
  | "maxWidth"
  | "margin"
  | "marginTop"
  | "marginBottom"
  | "marginStart"
  | "marginEnd"
  | "marginLeft"
  | "marginRight"
  | "marginHorizontal"
  | "marginVertical"
  | "position"
  | "top"
  | "bottom"
  | "start"
  | "end"
  | "left"
  | "right"
  | "zIndex"
>

export type ButtonProps = {
  variant: ButtonVariant
  /**
   * The action deletes or loses something, in a button that is not the main one of
   * its page. On iPhone the label takes the red of such an action, and the variant
   * keeps its shape. Android keeps the label of the variant.
   */
  losesData?: boolean | undefined
  size?: ButtonSize
  shape?: ButtonShape
  label: string
  onPress: () => void
  accessibilityLabel?: string
  accessibilityHint?: string
  accessibilityRole?: "button" | "link"
  icon?: ButtonIcon
  brand?: ButtonBrand
  iconPosition?: "leading" | "trailing"
  disabled?: boolean
  busy?: boolean
  testID?: string
  style?: StyleProp<ButtonLayoutStyle>
}

type VariantSpec = {
  fill?: ThemeColor
  outline?: true
  /** Absent: the color of an action that deletes, which differs per system. */
  label?: ThemeColor
}

const variants: Record<ButtonVariant, VariantSpec> = {
  filled: { fill: "primaryStrong", label: "onPrimary" },
  tonal: { fill: "backgroundElement", label: "text" },
  outlined: { outline: true, label: "actionText" },
  text: { label: "actionText" },
  destructive: { fill: "destructiveSoft" },
}

const sizes = {
  small: {
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing.twoHalf,
    textPaddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    type: "label",
    icon: IconSize.medium,
  },
  medium: {
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing.four,
    textPaddingHorizontal: Spacing.twoHalf,
    paddingVertical: Spacing.two,
    type: "label",
    icon: IconSize.medium,
  },
  large: {
    minHeight: MinTouchTarget + Spacing.two,
    paddingHorizontal: Spacing.five,
    textPaddingHorizontal: Spacing.three,
    paddingVertical: Spacing.twoHalf,
    type: "headline",
    icon: IconSize.large,
  },
} as const satisfies Record<ButtonSize, object>

function useLabelColor({
  variant,
  losesData,
  brand,
}: {
  variant: ButtonVariant
  losesData: boolean
  brand: ButtonBrand | undefined
}): string {
  const theme = useTheme()
  const destructiveColor = useDestructiveTextColor()
  if (brand) return brand.text
  const { label } = variants[variant]
  if (!label || (losesData && Platform.OS === "ios")) return destructiveColor
  return theme[label]
}

export function Button({
  variant,
  losesData = false,
  size = "medium",
  shape = "rounded",
  label,
  onPress,
  accessibilityLabel = label,
  accessibilityHint,
  accessibilityRole = "button",
  icon,
  brand,
  iconPosition = "leading",
  disabled = false,
  busy = false,
  testID,
  style,
}: ButtonProps) {
  const theme = useTheme()
  const blocked = disabled || busy
  const spec = variants[variant]
  const metrics = sizes[size]
  const labelColor = useLabelColor({ variant, losesData, brand })
  const ios = Platform.OS === "ios"

  const glyph =
    icon && !busy ? (
      <Icon {...icon} size={metrics.icon} color={labelColor} scaling="text" />
    ) : null

  return (
    <Pressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: blocked, busy }}
      disabled={blocked}
      onPress={blocked ? undefined : onPress}
      android_ripple={
        ios || blocked ? undefined : { color: theme.ripple, foreground: true }
      }
      style={({ pressed }) =>
        StyleSheet.flatten([
          styles.base,
          ios ? styles.ios : styles.android,
          shape === "capsule" ? styles.capsule : null,
          {
            minHeight: metrics.minHeight,
            paddingHorizontal:
              variant === "text"
                ? metrics.textPaddingHorizontal
                : metrics.paddingHorizontal,
            paddingVertical: metrics.paddingVertical,
          },
          spec.fill ? { backgroundColor: theme[spec.fill] } : null,
          spec.outline ? { borderWidth: 1, borderColor: theme.outline } : null,
          brand
            ? {
                backgroundColor: brand.background,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: brand.border,
              }
            : null,
          {
            opacity: blocked
              ? StateOpacity.disabled
              : pressed && ios
                ? StateOpacity.pressed
                : 1,
          },
          style,
        ])
      }
    >
      {busy ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <ActivityIndicator
            testID={testID === undefined ? undefined : `${testID}-progress`}
            size="small"
            color={labelColor}
          />
        </View>
      ) : null}
      {brand && !busy ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {brand.logo}
        </View>
      ) : null}
      {iconPosition === "leading" ? glyph : null}
      <ThemedText
        type={metrics.type}
        numberOfLines={16}
        style={[styles.label, { color: labelColor }]}
      >
        {label}
      </ThemedText>
      {iconPosition === "trailing" ? glyph : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    minWidth: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    borderRadius: Radii.large,
  },
  capsule: { borderRadius: Radii.pill },
  ios: { borderCurve: "continuous" },
  android: { overflow: "hidden" },
  label: { textAlign: "center", flexShrink: 1 },
})
