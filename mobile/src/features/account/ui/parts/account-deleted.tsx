import { useAccount } from "@/features/account/data"
import { accountPart } from "@/features/account/ui/account-part"
import { AccountDeletedNotice } from "@/features/account/ui/leaving"

function AccountDeleted() {
  return <AccountDeletedNotice client={useAccount().client} />
}

export const accountDeletedPart = accountPart(
  "accountDeleted",
  ["accountDeleted"],
  AccountDeleted,
)
