import { useAccount } from "@/features/account/data"

import { accountRoute } from "./account-route"
import { SignOutContent } from "./leaving/sign-out-content"

function SignOutSheetContent() {
  return <SignOutContent client={useAccount().client} />
}

export const SignOutSheet = accountRoute(SignOutSheetContent)
