import { router } from "expo-router"

import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { SignOutRow } from "@/features/account/ui/leaving"

function SignOut() {
  return <SignOutRow onPress={() => router.push("/account/sign-out")} />
}

export const signOutPart = accountPart("signOut", SIGNED_IN, SignOut)
