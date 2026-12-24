import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"

// T30. The texts thrown away by a deletion, kept for 30 days.
function OfferedTexts() {
  return null
}

export const offeredTextsPart = accountPart(
  "offeredTexts",
  SIGNED_IN,
  OfferedTexts,
)
