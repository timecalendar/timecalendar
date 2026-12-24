import type { SyncDetails, SyncStatus } from "@timecalendar/client-core/sync"
import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { formatClockTime, resolveLocale } from "@/features/calendar/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

/** An hour alone would be read as one of today. */
function isToday(date: Date, zone: string): boolean {
  const getDay = (of: Date) => formatInTimeZone(of, zone, "yyyy-MM-dd")
  return getDay(date) === getDay(new Date())
}

/** Above it, `syncStopped` says why nothing moves. This says what is known. */
export function LastSync({
  state: { status, lastSyncAt, waiting, supportCode, lastError },
  deviceKind,
}: {
  state: SyncDetails & { status: SyncStatus }
  deviceKind?: DeviceKind
}) {
  const { t, i18n } = useTranslation()
  const device = useDeviceName(deviceKind)
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const locale = resolveLocale(i18n.language)

  const getLastSync = (at: string): string => {
    const date = new Date(at)
    const time = formatClockTime(date, locale, zone, uses24HourClock)
    const isUpToDate = status === "upToDate"
    if (isToday(date, zone))
      return t(isUpToDate ? "account.sync.upToDate" : "account.sync.last", {
        time,
      })
    return t(isUpToDate ? "account.sync.upToDateOn" : "account.sync.lastOn", {
      time,
      date: formatInTimeZone(date, zone, "d MMMM", {
        locale: locale === "fr" ? fr : enUS,
      }),
    })
  }

  return (
    <ListSection>
      {waiting > 0 ? (
        <ListRow
          label={t("account.sync.waiting", { count: waiting, device })}
          testID="account-sync-waiting"
        />
      ) : null}
      {lastSyncAt ? (
        <ListRow label={getLastSync(lastSyncAt)} testID="account-sync-last" />
      ) : null}
      <ListRow
        label={t("account.sync.supportCode")}
        // The last error is for support: it has no sentence.
        value={lastError ? `${supportCode} ${lastError}` : supportCode}
        testID="account-sync-support-code"
      />
    </ListSection>
  )
}

export const lastSyncPart = accountPart("lastSync", SIGNED_IN, LastSync)
