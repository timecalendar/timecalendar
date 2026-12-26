import type { SyncStatus } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"

import { NativeListRow } from "@/components/chrome"
import { useAccount } from "@/features/account/data"

// Being offline is no pause: the sync starts again by itself.
const VALUES: Partial<Record<SyncStatus, "joining" | "paused" | null>> = {
  signedOut: null,
  accountDeleted: null,
  joining: "joining",
  paused: "paused",
  sessionEnded: "paused",
  updateRequired: "paused",
  notStarted: "paused",
}

/** The way to the account in Settings. Shown by `useIsAccountOffered`. */
export function AccountRow() {
  const { t } = useTranslation()
  const { status } = useAccount().state
  const value = status in VALUES ? VALUES[status] : "signedIn"
  return (
    <NativeListRow
      kind="navigation"
      href="/account"
      label={t("account.title")}
      icon={{
        ios: "person.crop.circle",
        android: "person",
        tone: "blue",
      }}
      hint={t("account.session.row.hint")}
      value={value ? t(`account.session.row.${value}`) : undefined}
      testID="settings-account"
    />
  )
}
