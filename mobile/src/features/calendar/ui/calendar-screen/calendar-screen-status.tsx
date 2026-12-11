import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { ErrorNotice, type StatusSymbol, StatusView } from "@/design"
import { Spacing } from "@/theme"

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
  inset = true,
}: {
  status: CalendarStatus | null
  isSyncing: boolean
  onRetry: () => void
  onManageCalendars?: () => void
  /** Off when a parent lane already pads the banner horizontally. */
  inset?: boolean
}) {
  const { t } = useTranslation()
  if (status === null) return null
  const bannerStyle = [styles.banners, !inset && styles.flush]
  if (status === "sync-error" || status === "offline") {
    return (
      <View style={bannerStyle}>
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
  const manage = status === "empty" ? undefined : onManageCalendars
  const message = {
    empty: t("calendar.empty"),
    "no-calendars": t("calendar.status.noCalendars"),
    "all-hidden": t("calendar.status.allHidden"),
  }[status]
  const testID = status === "empty" ? "calendar-empty" : `calendar-${status}`
  const symbols: Record<typeof status, StatusSymbol> = {
    empty: { ios: "calendar", android: "event_busy" },
    "no-calendars": { ios: "calendar.badge.plus", android: "calendar_month" },
    "all-hidden": { ios: "eye.slash", android: "visibility_off" },
  }
  return (
    <View style={bannerStyle}>
      {manage === undefined ? (
        <StatusView
          kind="empty"
          presentation="inline"
          testID={testID}
          announcementKey={status}
          title={message}
          symbol={symbols[status]}
          secondaryAction={{
            label: t("calendar.sync.refresh"),
            accessibilityLabel: t("calendar.sync.refreshLabel"),
            testID: "calendar-empty-refresh",
            onPress: onRetry,
            disabled: isSyncing,
            busy: isSyncing,
          }}
        />
      ) : (
        <StatusView
          kind="empty"
          presentation="inline"
          testID={testID}
          announcementKey={status}
          title={message}
          symbol={symbols[status]}
          action={{
            label: t("calendar.status.manage"),
            accessibilityLabel: t("calendar.status.manageLabel"),
            testID: "calendar-manage",
            onPress: manage,
          }}
        />
      )}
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
  flush: { paddingHorizontal: 0 },
})
