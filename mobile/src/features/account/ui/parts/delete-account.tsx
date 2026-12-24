import { router } from "expo-router"

import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { DeleteAccountRow } from "@/features/account/ui/leaving"

function DeleteAccount() {
  return <DeleteAccountRow onPress={() => router.push("/account/delete")} />
}

export const deleteAccountPart = accountPart(
  "deleteAccount",
  SIGNED_IN,
  DeleteAccount,
)
