import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"

// T29. Opens the sheet `/account/delete`. Works when sync is paused.
function DeleteAccount() {
  return null
}

export const deleteAccountPart = accountPart(
  "deleteAccount",
  SIGNED_IN,
  DeleteAccount,
)
