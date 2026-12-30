import { createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { deletionSearch } from "@/modules/account-deletion/business/deletionSearch"
import { getDeletionState } from "@/modules/account-deletion/data/accountDeletionServerFns"
import { AccountDeletionPage } from "@/modules/account-deletion/pages/AccountDeletionPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/account-deletion/en")({
  validateSearch: deletionSearch,
  staticData: { i18n: [["en", ["accountDeletion"]]] },
  beforeLoad: () => loadNamespaces("en", ["accountDeletion"]),
  loader: () => getDeletionState(),
  head: () => ({
    meta: [
      { title: "Delete your account - TimeCalendar" },
      // Until the published texts about accounts are live (T35).
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Page,
})

function Page() {
  return (
    <HomeLayout>
      <AccountDeletionPage
        lang="en"
        state={Route.useLoaderData()}
        notice={Route.useSearch().notice}
      />
    </HomeLayout>
  )
}
