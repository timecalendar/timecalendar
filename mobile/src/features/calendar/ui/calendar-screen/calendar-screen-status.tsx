import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { useIsOnline } from "@/api/query-managers"
import { ErrorNotice, type StatusSymbol, StatusView } from "@/design"
import {
  useUserCalendars,
  useUserCalendarsLoaded,
} from "@/features/calendar-sources"
import {
  FirstDownloadNotice,
  type FirstDownload,
  useFirstDownload,
} from "@/features/calendar/ui/first-download-notice"
import { Spacing } from "@/theme"

/**
 * What the calendar should tell the user, most urgent first:
 * - `offline`: the device has no network; the shown events are the last update.
 * - `sync-error`: the last refresh failed (offline or server); the shown events
 *   are the last good update.
 * - `no-calendars`: nothing is subscribed, so a refresh cannot bring events.
 *   The screen's floating import prompt says so, over the grid instead of
 *   above it, so this banner stays out of the flow.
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

/**
 * The screen-wide status, plus whether no calendar exists at all. The latter is
 * its own fact, not the status: an offline or failed refresh outranks it in the
 * banner, yet the floating import prompt still offers the way in.
 */
export function useCalendarScreenStatus(
  isError: boolean,
  updatedNoticeKey: number | null,
) {
  const calendars = useUserCalendars()
  const calendarsLoaded = useUserCalendarsLoaded()
  const status = resolveCalendarStatus({
    isOnline: useIsOnline(),
    isError,
    calendarsLoaded,
    calendarCount: calendars.length,
    visibleCalendarCount: calendars.filter((calendar) => calendar.visible)
      .length,
  })
  const download = useFirstDownload(calendars)
  return {
    banner: {
      download,
      status: !download || download.showRefreshStatus ? status : null,
    },
    noticeKey: download ? null : updatedNoticeKey,
    showEmpty: calendarsLoaded && status === null && !download,
    hasNoCalendars: calendarsLoaded && calendars.length === 0,
  }
}

export function CalendarScreenStatus({
  download,
  status,
  isSyncing,
  onRetry,
  onManageCalendars,
  inset = true,
}: {
  download?: FirstDownload | null
  status: CalendarStatus | null
  isSyncing: boolean
  onRetry: () => void
  onManageCalendars?: () => void
  /** Off when a parent lane already pads the banner horizontally. */
  inset?: boolean
}) {
  const { t } = useTranslation()
  const bannerStyle = [styles.banners, !inset && styles.flush]
  const notice = download ? (
    <FirstDownloadNotice download={download} onRetry={onRetry} />
  ) : null
  if (status === null || status === "no-calendars")
    return notice ? <View style={bannerStyle}>{notice}</View> : null
  if (status === "sync-error" || status === "offline") {
    return (
      <View style={bannerStyle}>
        {notice}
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
    "all-hidden": t("calendar.status.allHidden"),
  }[status]
  const testID = status === "empty" ? "calendar-empty" : `calendar-${status}`
  const symbols: Record<typeof status, StatusSymbol> = {
    empty: { ios: "calendar", android: "event_busy" },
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
