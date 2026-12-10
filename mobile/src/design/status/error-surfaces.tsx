import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import { Button } from "@/design/button/button"
import { Icon } from "@/design/icon/icon"
import type { StatusAction } from "@/design/status/status-view"
import { ThemedText } from "@/design/text/themed-text"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { IconSize, Radii, Spacing, useTheme } from "@/theme"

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
        {
          backgroundColor: theme.errorSurface,
          padding: compact ? Spacing.two : Spacing.three,
        },
        style,
      ]}
    >
      <View style={styles.body}>
        <Icon
          ios="exclamationmark.triangle.fill"
          android="error_outline"
          size={IconSize.large}
          color={theme.error}
          scaling="text"
          {...(testID === undefined ? {} : { testID: `${testID}-icon` })}
        />
        <View style={styles.message}>
          <ErrorMessage title={title} message={message} />
        </View>
      </View>
      {action ? <Button variant="text" {...action} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  title: { marginBottom: Spacing.two },
  notice: {
    borderRadius: Radii.large,
    borderCurve: "continuous",
    gap: Spacing.two,
  },
  body: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.twoHalf,
  },
  message: { flex: 1 },
})
