import { accountPart } from "@/features/account/ui/account-part"
import { SyncRunning } from "@/features/account/ui/shared/sync-running"

// T27. Whether everything is in the account.
export const syncRunningPart = accountPart(
  "syncRunning",
  ["upToDate", "waiting"],
  ({ state }) => <SyncRunning state={state} />,
)
