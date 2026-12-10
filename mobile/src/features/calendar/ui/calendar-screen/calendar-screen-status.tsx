import { useTranslation } from "react-i18next"
import { Pressable, StyleSheet, View } from "react-native"

import { ErrorNotice, ThemedText } from "@/design"
import { Radii, Spacing, useTheme } from "@/theme"

/**
 * What the calendar should tell the user above its content, most urgent first:
 * - `offline`: the device has no network; the shown events are the last update.
 * - `sync-error`: the last refresh failed (offline or server); the shown events
 *   are the last good update.
 * - `no-calendars`: nothing is subscribed, so a refresh cannot bring events.
 * - `all-hidden`: calendars exist but every one is hidden.
 * - `empty`: the visible period has no events (Agenda only — an empty grid
 *   already says so in Day and Week).
 */
export type CalendarStatus =
  | "offline"
  | "sync-error"
  | "no-calendars"
  | "all-hidden"
  | "empty"

/** The screen-wide status, before the Agenda's own empty-period check. */
export function resolveCalendarStatus({
  isOnline,
  isError,
  calendarsLoaded,
  calendarCount,
  visibleCalendarCount,
}: {
  isOnline: boolean
  isError: boolean
  calendarsLoaded: boolean
  calendarCount: number
  visibleCalendarCount: number
}): Exclude<CalendarStatus, "empty"> | null {
  if (!isOnline) return "offline"
  if (isError) return "sync-error"
  if (!calendarsLoaded) return null
  if (calendarCount === 0) return "no-calendars"
  if (visibleCalendarCount === 0) return "all-hidden"
  return null
}

export function CalendarScreenStatus({
  status,
  isSyncing,
  onRetry,
  onManageCalendars,
}: {
  status: CalendarStatus | null
  isSyncing: boolean
  onRetry: () => void
  onManageCalendars?: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  if (status === null) return null
  if (status === "sync-error" || status === "offline") {
    return (
      <View style={styles.banners}>
        <ErrorNotice
          compact
          testID={
            status === "offline" ? "calendar-offline" : "calendar-sync-error"
          }
          message={t(
            status === "offline"
              ? "calendar.sync.offline"
              : "calendar.sync.error",
          )}
          action={{
            label: t("calendar.sync.retry"),
            accessibilityLabel: t("calendar.sync.retryLabel"),
            testID: "calendar-sync-retry",
            onPress: onRetry,
            busy: isSyncing,
          }}
        />
      </View>
    )
  }
  const manages = status !== "empty" && onManageCalendars !== undefined
  const message = {
    empty: t("calendar.empty"),
    "no-calendars": t("calendar.status.noCalendars"),
    "all-hidden": t("calendar.status.allHidden"),
  }[status]
  return (
    <View style={styles.banners}>
      <View style={styles.emptyState}>
        <ThemedText
          themeColor="textSecondary"
          accessibilityLiveRegion="polite"
          accessibilityRole="text"
          testID={status === "empty" ? "calendar-empty" : `calendar-${status}`}
        >
          {message}
        </ThemedText>
        <Pressable
          testID={manages ? "calendar-manage" : "calendar-empty-refresh"}
          accessibilityRole="button"
          accessibilityLabel={
            manages
              ? t("calendar.status.manageLabel")
              : t("calendar.sync.refreshLabel")
          }
          accessibilityState={{ disabled: !manages && isSyncing }}
          disabled={!manages && isSyncing}
          hitSlop={Spacing.two}
          onPress={manages ? onManageCalendars : onRetry}
          style={[
            styles.retryButton,
            { backgroundColor: theme.backgroundElement },
          ]}
        >
          <ThemedText type="smallBold">
            {manages ? t("calendar.status.manage") : t("calendar.sync.refresh")}
          </ThemedText>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // Never shrinks under the list below it: the list takes what is left.
  banners: {
    flexShrink: 0,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.two,
  },
  emptyState: { gap: Spacing.two, alignItems: "flex-start" },
  retryButton: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    justifyContent: "center",
    borderRadius: Radii.medium,
  },
})
