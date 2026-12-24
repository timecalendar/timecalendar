import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"

// T29. Opens the sheet `/account/sign-out`.
function SignOut() {
  return null
}

export const signOutPart = accountPart("signOut", SIGNED_IN, SignOut)
