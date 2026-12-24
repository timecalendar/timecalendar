import { useAccount } from "@/features/account/data"

import { accountRoute } from "./account-route"
import { DifferencesContent } from "./joining/differences-content"

// T28. Behind [Compare], at the end of the joining sheet.
function DifferencesPageContent() {
  return <DifferencesContent client={useAccount().client} />
}

export const DifferencesPage = accountRoute(DifferencesPageContent)
