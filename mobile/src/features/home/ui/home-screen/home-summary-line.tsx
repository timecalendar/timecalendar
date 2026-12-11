import type { SFSymbol } from "expo-symbols"
import { useTranslation } from "react-i18next"
import { Platform, Pressable, StyleSheet, View } from "react-native"

import { Icon, joinRowName, type MaterialGlyph, ThemedText } from "@/design"
import type { HomeSyncStatus } from "@/features/home/data"
import {
  IconSize,
  ListGeometry,
  MinTouchTarget,
  Spacing,
  StateOpacity,
  useTheme,
  TypeRamp,
} from "@/theme"

export type HomeSummaryLineProps = {
  /** The day's facts ("In Applied Physics until 15:30, free at 17:15"). */
  summary: string
  /** Optional bolded trailing phrase inside `summary` (e.g. "free at 17:15"). */
  highlightTail?: boolean
  status: HomeSyncStatus | undefined
  /** "Offline, updated 09:12" when known, else "Offline". */
  offlineText: string
  isSyncing: boolean
  onRetry: () => void
}

function splitTailPhrase(
  summary: string,
): { lead: string; tail: string } | undefined {
  const comma = summary.lastIndexOf(", ")
  const period = summary.lastIndexOf(". ")
  const splitAt = Math.max(comma, period)
  if (splitAt === -1) return undefined
  const cut = splitAt + 2
  const tail = summary.slice(cut)
  if (tail.length === 0) return undefined
  return { lead: summary.slice(0, cut), tail }
}

// The line under the date title. It states the day's facts, or, when the shown
// events may be stale, replaces them with one quiet status. After a failed
// refresh that status is itself the Retry control: a full-width row at least
// 44pt tall, a real touch target (and focus frame), not a link inside a line
// of text.
export function HomeSummaryLine({
  summary,
  highlightTail = false,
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
    const retry = t("calendar.sync.retry")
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
        android_ripple={ios ? undefined : { color: theme.ripple }}
        style={({ pressed }) => [
          styles.line,
          styles.retry,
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
              <>
                {". "}
                <ThemedText type="callout" tone="action">
                  {retry}
                </ThemedText>
              </>
            )}
          </ThemedText>
        </View>
      </Pressable>
    )
  }

  const parts = highlightTail ? splitTailPhrase(summary) : undefined

  return (
    <View style={styles.line}>
      <ThemedText
        testID="home-summary"
        type="callout"
        tone="secondary"
        style={styles.text}
      >
        {parts === undefined ? (
          summary
        ) : (
          <>
            {parts.lead}
            <ThemedText type="label" tone="primary">
              {parts.tail}
            </ThemedText>
          </>
        )}
      </ThemedText>
    </View>
  )
}

// The quiet confirmation under the day's events that the timetable is fresh:
// "Updated 09:38" (or the date when it was before today).
export function HomeUpdatedLine({ text }: { text: string }) {
  return (
    <ThemedText
      testID="home-updated"
      type="footnote"
      tone="secondary"
      style={styles.updated}
    >
      {text}
    </ThemedText>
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

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: Spacing.one + Spacing.half,
    minHeight: LINE_HEIGHT,
  },
  retry: { alignSelf: "stretch", minHeight: MinTouchTarget },
  text: { flexShrink: 1 },
  pressed: { opacity: StateOpacity.pressed },
  // The blocks above end with the section gap.
  updated: { paddingHorizontal: ListGeometry.rowPaddingHorizontal },
})
