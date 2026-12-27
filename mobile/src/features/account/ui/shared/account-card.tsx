import type {
  SignInIdentity,
  SyncDetails,
  SyncState,
  SyncStatus,
} from "@timecalendar/client-core/sync"
import { formatInTimeZone } from "date-fns-tz"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import {
  formatClockTime,
  formatDayAs,
  resolveLocale,
} from "@/features/calendar/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { ListGeometry } from "@/theme"

import { type DeviceKind, useDeviceName } from "./device"
import { getAddressText, getMethodText } from "./identity-text"
import { MethodTile } from "./method-logo"

type SignedIn = SyncDetails & { status: SyncStatus }

/** An hour alone would be read as one of today. */
function isToday(date: Date, zone: string): boolean {
  const getDay = (of: Date) => formatInTimeZone(of, zone, "yyyy-MM-dd")
  return getDay(date) === getDay(new Date())
}

/** Who is signed in and, under it, whether everything is in the account. */
export function AccountCard({
  identity,
  state,
  deviceKind,
}: {
  identity: SignInIdentity | null
  state: SyncState
  deviceKind?: DeviceKind | undefined
}) {
  const { t } = useTranslation()
  const sync = useSyncRow("lastSyncAt" in state ? state : null, deviceKind)
  if (!identity && !sync) return null
  return (
    <ListSection>
      {identity ? (
        <IdentityRow
          identity={identity}
          method={getMethodText(identity, t, state.status === "sessionEnded")}
        />
      ) : null}
      {sync ? <ListRow {...sync} testID="account-sync-status" /> : null}
    </ListSection>
  )
}

function IdentityRow({
  identity,
  method,
}: {
  identity: SignInIdentity
  method: string
}) {
  const { t } = useTranslation()
  const address = getAddressText(identity, t)
  const isHidden = identity.address === null
  return (
    <ListRow
      // "Hidden address" alone would not say which account it is.
      label={isHidden ? method : address}
      subtitle={isHidden ? address : method}
      leading={{
        element: <MethodTile method={identity.method} />,
        width: ListGeometry.ios.leadingIconTile,
      }}
      testID="account-identity"
    />
  )
}

/** One row: what waits first, then when it was last in order. */
function useSyncRow(state: SignedIn | null, deviceKind?: DeviceKind) {
  const { t, i18n } = useTranslation()
  const device = useDeviceName(deviceKind)
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const locale = resolveLocale(i18n.language)
  if (!state) return null

  const getLastSync = (at: string): string => {
    const date = new Date(at)
    const time = formatClockTime(date, locale, zone, uses24HourClock)
    return isToday(date, zone)
      ? t("account.sync.last", { time })
      : t("account.sync.lastOn", {
          time,
          date: formatDayAs(date, "d MMMM", locale, zone),
        })
  }

  const { status, waiting, lastSyncAt } = state
  const last = lastSyncAt ? getLastSync(lastSyncAt) : undefined
  if (waiting > 0)
    return {
      label: t("account.sync.waiting", { count: waiting }),
      // Stopped, the notice under the card says it with the reason.
      subtitle:
        status === "waiting" ? t("account.sync.waitingSafe", { device }) : last,
      leading: {
        icon: {
          ios: "arrow.up",
          android: "cloud_upload",
          tone: "orange",
        },
      },
    } as const
  if (status === "upToDate")
    return {
      label: t("account.sync.upToDate"),
      subtitle: last,
      leading: {
        icon: { ios: "checkmark", android: "check_circle", tone: "green" },
      },
    } as const
  if (!last) return null
  return {
    label: last,
    leading: { icon: { ios: "clock", android: "schedule", tone: "gray" } },
  } as const
}
