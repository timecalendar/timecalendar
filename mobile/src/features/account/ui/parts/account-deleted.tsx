import { accountPart } from "@/features/account/ui/account-part"

// T29. "This account was deleted", why, and the way to remove the data that this
// phone keeps.
function AccountDeleted() {
  return null
}

export const accountDeletedPart = accountPart(
  "accountDeleted",
  ["accountDeleted"],
  AccountDeleted,
)
