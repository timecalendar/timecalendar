import { accountPart } from "@/features/account/ui/account-part"

// T25. What an account is, the three buttons, what is saved and where.
function SignedOut() {
  return null
}

export const signedOutPart = accountPart(
  "signedOut",
  ["signedOut", "accountDeleted"],
  SignedOut,
)
