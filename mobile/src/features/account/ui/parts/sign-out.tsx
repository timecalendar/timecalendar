import { router } from "expo-router"

import { useAccountServer } from "@/features/account/data/leaving"
import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { SignOutRows } from "@/features/account/ui/leaving"

function SignOut() {
  return (
    <SignOutRows
      server={useAccountServer()}
      onSignOut={() => router.push("/account/sign-out")}
    />
  )
}

export const signOutPart = accountPart("signOut", SIGNED_IN, SignOut)
