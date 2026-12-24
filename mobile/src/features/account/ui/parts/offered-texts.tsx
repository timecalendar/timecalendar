import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { OfferedTextsList } from "@/features/account/ui/trouble/offered-texts"

// T30. The texts thrown away by a deletion, kept for 30 days. They follow the data of
// the phone, not the account: also after signing out with the data kept, and after the
// account was deleted.
function OfferedTexts() {
  return <OfferedTextsList />
}

export const offeredTextsPart = accountPart(
  "offeredTexts",
  [...SIGNED_IN, "signedOut", "accountDeleted"],
  OfferedTexts,
)
