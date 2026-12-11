import {
  ActivityIndicator,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import { Icon } from "@/design/icon/icon"
import type { StatusAction } from "@/design/status/status-view"
import { ThemedText } from "@/design/text/themed-text"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

type SurfaceProps = {
  message: string
  testID?: string
  style?: StyleProp<ViewStyle>
}

function ErrorMessage({
  title,
  message,
}: {
  title?: string | undefined
  message: string
}) {
  useErrorAnnouncement(title ? `${title}. ${message}` : message)
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion={Platform.OS === "android" ? "polite" : undefined}
    >
      {title ? (
        <ThemedText
          type="sectionTitle"
          accessibilityRole="header"
          themeColor="onErrorSurface"
          style={styles.title}
        >
          {title}
        </ThemedText>
      ) : null}
      <ThemedText themeColor="onErrorSurface">{message}</ThemedText>
    </View>
  )
}

export function FieldError({ message, testID, style }: SurfaceProps) {
  useErrorAnnouncement(message)
  return (
    <View style={style}>
      <ThemedText
        testID={testID}
        type="small"
        themeColor="error"
        accessibilityRole="alert"
        accessibilityLiveRegion={
          Platform.OS === "android" ? "polite" : undefined
        }
      >
        {message}
      </ThemedText>
    </View>
  )
}

export function ErrorNotice({
  title,
  message,
  action,
  compact = false,
  testID,
  style,
}: SurfaceProps & {
  title?: string
  action?: StatusAction
  compact?: boolean
}) {
  const theme = useTheme()
  // A translucent red wash (iOS systemRed tint, the M3 errorContainer role)
  // with a leading warning glyph: an error never reads as a neutral card.
  return (
    <View
      testID={testID}
      style={[
        styles.notice,
        compact ? styles.compact : styles.regular,
        action ? styles.withAction : null,
        { backgroundColor: theme.errorSurface },
        style,
      ]}
    >
      <Icon
        ios="exclamationmark.triangle.fill"
        android="error_outline"
        size={IconSize.large}
        color={theme.error}
        scaling="text"
        {...(testID === undefined ? {} : { testID: `${testID}-icon` })}
      />
      <View style={styles.column}>
        <ErrorMessage title={title} message={message} />
        {action ? <NoticeAction {...action} /> : null}
      </View>
    </View>
  )
}

// The recovery action sits in the message column, in the notice's own
// on-error ink: brand-pink `actionText` clashes with the red wash. Its label
// lines up with the copy above while the pressable keeps a full touch target.
function NoticeAction({
  label,
  onPress,
  accessibilityLabel = label,
  accessibilityHint,
  accessibilityRole = "button",
  disabled = false,
  busy = false,
  testID,
}: StatusAction) {
  const theme = useTheme()
  const blocked = disabled || busy
  const ios = Platform.OS === "ios"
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
          styles.action,
          ios ? styles.actionIos : styles.actionAndroid,
          {
            opacity: blocked
              ? StateOpacity.disabled
              : pressed && ios
                ? StateOpacity.pressed
                : 1,
          },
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
            color={theme.onErrorSurface}
          />
        </View>
      ) : null}
      <ThemedText
        type="label"
        themeColor="onErrorSurface"
        numberOfLines={16}
        style={styles.actionLabel}
      >
        {label}
      </ThemedText>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  title: { marginBottom: Spacing.two },
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.twoHalf,
    borderRadius: Radii.large,
    borderCurve: "continuous",
    paddingHorizontal: Spacing.three,
  },
  regular: { paddingTop: Spacing.three, paddingBottom: Spacing.three },
  compact: { paddingTop: Spacing.twoHalf, paddingBottom: Spacing.twoHalf },
  // The action's own vertical padding already pads the bottom edge.
  withAction: { paddingBottom: Spacing.one },
  column: { flex: 1, gap: Spacing.one },
  action: {
    alignSelf: "flex-start",
    minHeight: MinTouchTarget,
    minWidth: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    // Pull the hit area out so the label starts on the message's left edge.
    marginStart: -Spacing.two,
    borderRadius: Radii.medium,
  },
  actionIos: { borderCurve: "continuous" },
  actionAndroid: { overflow: "hidden" },
  actionLabel: { flexShrink: 1, textDecorationLine: "underline" },
})
