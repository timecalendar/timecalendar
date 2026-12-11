import type { SFSymbol } from "expo-symbols"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { Icon, joinRowName, type MaterialGlyph, ThemedText } from "@/design"
import type { HomeSyncStatus } from "@/features/home/data"
import {
  IconSize,
  MinTouchTarget,
  Spacing,
  StateOpacity,
  useTheme,
  TypeRamp,
} from "@/theme"

export type HomeSummaryLineProps = {
  /** The day's facts ("3 classes · 1 personal event"). */
  summary: string
  status: HomeSyncStatus | undefined
  /** "Offline · updated 09:12" when known, else "Offline". */
  offlineText: string
  isSyncing: boolean
  onRetry: () => void
}

// The line under the date title. It states the day's facts, or, when the shown
// events may be stale, replaces them with one quiet status (with Retry after a
// failed refresh). It keeps one line height in every state, so the agenda
// below never moves.
export function HomeSummaryLine({
  summary,
  status,
  offlineText,
  isSyncing,
  onRetry,
}: HomeSummaryLineProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const ios = Platform.OS === "ios"

  if (status === "offline") {
    return (
      <View testID="home-offline" accessible style={styles.line}>
        <StatusGlyph ios="wifi.slash" android="wifi_off" />
        <ThemedText type="callout" tone="secondary" style={styles.text}>
          {offlineText}
        </ThemedText>
      </View>
    )
  }

  if (status === "sync-error") {
    const message = t(
      isSyncing ? "home.status.refreshing" : "home.status.syncError",
    )
    const retry = ` · ${t("calendar.sync.retry")}`
    return (
      <Pressable
        testID="home-sync-retry"
        accessibilityRole="button"
        accessibilityLabel={joinRowName([
          t("home.status.syncError"),
          t("calendar.sync.retry"),
        ])}
        accessibilityHint={t("calendar.sync.retryLabel")}
        accessibilityState={{ disabled: isSyncing, busy: isSyncing }}
        disabled={isSyncing}
        onPress={onRetry}
        // The line keeps its text height; the touch target reaches 44pt.
        hitSlop={RETRY_HIT_SLOP}
        android_ripple={ios ? undefined : { color: theme.ripple }}
        style={({ pressed }) => [
          styles.line,
          ios && pressed ? styles.pressed : null,
        ]}
      >
        <StatusGlyph
          ios="exclamationmark.arrow.circlepath"
          android="sync_problem"
        />
        <View style={styles.text}>
          <ThemedText testID="home-sync-error" type="callout" tone="secondary">
            {message}
            {isSyncing ? null : (
              <ThemedText type="callout" tone="action">
                {retry}
              </ThemedText>
            )}
          </ThemedText>
        </View>
      </Pressable>
    )
  }

  return (
    <View style={styles.line}>
      <ThemedText
        testID="home-summary"
        type="callout"
        tone="secondary"
        style={styles.text}
      >
        {summary}
      </ThemedText>
    </View>
  )
}

function StatusGlyph({
  ios,
  android,
}: {
  ios: SFSymbol
  android: MaterialGlyph
}) {
  const theme = useTheme()
  return (
    <Icon
      ios={ios}
      android={android}
      size={IconSize.small}
      color={theme.textSecondary}
      scaling="fixed"
    />
  )
}

const LINE_HEIGHT = TypeRamp.callout.style.lineHeight ?? MinTouchTarget / 2
const RETRY_HIT_SLOP = {
  top: Math.max(0, (MinTouchTarget - LINE_HEIGHT) / 2),
  bottom: Math.max(0, (MinTouchTarget - LINE_HEIGHT) / 2),
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: Spacing.one + Spacing.half,
    minHeight: LINE_HEIGHT,
  },
  text: { flexShrink: 1 },
  pressed: { opacity: StateOpacity.pressed },
})
