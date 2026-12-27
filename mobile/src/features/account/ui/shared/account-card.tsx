import type { SignInIdentity, SyncState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { SavedRow } from "@/features/account/ui/session/about-account"
import { ListGeometry } from "@/theme"

import { getAddressText, getMethodText } from "./identity-text"
import { MethodTile } from "./method-logo"
import { isRunning, useLastSyncText } from "./sync-state"

/** Who is signed in and, when the sync has stopped, what the account holds. */
export function AccountCard({
  identity,
  state,
}: {
  identity: SignInIdentity | null
  state: SyncState
}) {
  const { t } = useTranslation()
  const sync = useSyncRow(state)
  if (!identity && !sync) return null
  return (
    <ListSection>
      {identity ? (
        <IdentityRow
          identity={identity}
          method={getMethodText(identity, t, state.status === "sessionEnded")}
        />
      ) : null}
      {sync ? <ListRow {...sync} testID="account-last-sync" /> : null}
      <SavedRow
        leading={{
          icon: {
            ios: "checkmark.icloud",
            android: "cloud_done",
            tone: "gray",
          },
        }}
      />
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

/** Stopped, the top of the screen says why: this says what is in the account. */
function useSyncRow(state: SyncState) {
  const { t } = useTranslation()
  const last = useLastSyncText("lastSyncAt" in state ? state.lastSyncAt : null)
  if (!("waiting" in state) || isRunning(state)) return null
  if (state.waiting > 0)
    return {
      label: t("account.sync.waiting", { count: state.waiting }),
      subtitle: last,
      leading: {
        icon: { ios: "arrow.up", android: "cloud_upload", tone: "orange" },
      },
    } as const
  if (!last) return null
  return {
    label: last,
    leading: { icon: { ios: "clock", android: "schedule", tone: "gray" } },
  } as const
}
