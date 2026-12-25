import { useAccount } from "@/features/account/data"
import { useAccountServer } from "@/features/account/data/leaving"

import { accountRoute } from "./account-route"
import { DeleteContent } from "./leaving/delete-content"

function DeleteSheetContent() {
  const { client, identity } = useAccount()
  const server = useAccountServer()
  return <DeleteContent client={client} identity={identity} server={server} />
}

export const DeleteSheet = accountRoute(DeleteSheetContent)
