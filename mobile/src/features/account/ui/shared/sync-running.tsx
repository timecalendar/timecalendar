import { useTranslation } from "react-i18next"

import { type DeviceKind, useDeviceName } from "./device"
import { StatusHero } from "./status-hero"
import { type RunningState, useLastSyncText } from "./sync-state"

const ID = "account-sync-status"

/** The answer to "is everything saved?", in one look. */
export function SyncRunning({
  state,
  deviceKind,
}: {
  state: RunningState
  deviceKind?: DeviceKind | undefined
}) {
  const { t } = useTranslation()
  const device = useDeviceName(deviceKind)
  const last = useLastSyncText(state.lastSyncAt)
  if (state.waiting > 0)
    return (
      <StatusHero
        icon={{ ios: "arrow.triangle.2.circlepath", android: "sync" }}
        title={t("account.sync.waiting", { count: state.waiting })}
        caption={t("account.sync.waitingSafe", { device })}
        testID={ID}
      />
    )
  return (
    <StatusHero
      icon={{ ios: "checkmark.icloud", android: "cloud_done" }}
      tone="positive"
      title={t("account.sync.upToDate")}
      caption={last}
      testID={ID}
    />
  )
}
