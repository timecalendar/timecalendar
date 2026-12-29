import { router } from "expo-router"
import { useTranslation } from "react-i18next"

import { useIsOnline } from "@/api/query-managers"
import { ErrorNotice, StatusView, ThemedText } from "@/design"
import {
  effectiveCalendarName,
  useRefreshProblems,
  type UserCalendar,
} from "@/features/calendar-sources/data"
import { useCalendarSyncRunning } from "@/features/calendar/data/sync/sync"

/** A calendar that needs repair must not hide a different calendar's retry. */
export function useFirstDownload(calendars: readonly UserCalendar[]) {
  const problems = useRefreshProblems()
  const waiting = calendars.filter((c) => c.visible && c.awaitingClasses)
  if (waiting.length === 0) return null
  const unavailable = waiting.filter(
    ({ id, unavailableSince }) => unavailableSince || problems.has(id),
  )
  const pending = unavailable.length < waiting.length
  return {
    unavailable,
    pending,
    showRefreshStatus:
      !pending && calendars.some((c) => c.visible && !c.awaitingClasses),
  }
}

export type FirstDownload = NonNullable<ReturnType<typeof useFirstDownload>>

export function FirstDownloadNotice({
  download,
  onRetry,
}: {
  download: FirstDownload
  onRetry: () => void
}) {
  return (
    <>
      {download.pending ? <PendingDownload onRetry={onRetry} /> : null}
      <UnavailableCalendars unavailable={download.unavailable} />
    </>
  )
}

function UnavailableCalendars({
  unavailable,
}: {
  unavailable: readonly UserCalendar[]
}) {
  const { t } = useTranslation()
  const [first] = unavailable

  if (!first) return null
  const single = unavailable.length === 1
  return (
    <ErrorNotice
      compact
      testID="first-download-unavailable"
      message={t("calendar.download.unavailable", {
        count: unavailable.length,
        name: effectiveCalendarName(
          first.name,
          t("userCalendars.namePlaceholder"),
        ),
      })}
      action={{
        label: t("userCalendars.stopped.viewLabel", {
          count: unavailable.length,
        }),
        testID: "first-download-manage",
        onPress: () =>
          router.push(
            single
              ? { pathname: "/user-calendars/[id]", params: { id: first.id } }
              : "/user-calendars",
          ),
      }}
    />
  )
}

function PendingDownload({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  const online = useIsOnline()
  const running = useCalendarSyncRunning()

  if (online && running)
    return (
      <StatusView
        kind="loading"
        presentation="inline"
        title={t("calendar.download.loading")}
        testID="first-download-loading"
      />
    )

  if (!online)
    return (
      <ThemedText
        type="callout"
        tone="secondary"
        testID="first-download-offline"
      >
        {t("calendar.download.offline")}
      </ThemedText>
    )

  return (
    <ErrorNotice
      compact
      testID="first-download-failed"
      message={t("calendar.download.failed")}
      action={{
        label: t("calendar.sync.retry"),
        accessibilityLabel: t("calendar.sync.retryLabel"),
        testID: "first-download-retry",
        onPress: onRetry,
      }}
    />
  )
}
