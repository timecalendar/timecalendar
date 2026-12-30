import { createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { deletionSearch } from "@/modules/account-deletion/business/deletionSearch"
import { getDeletionState } from "@/modules/account-deletion/data/accountDeletionServerFns"
import { AccountDeletionPage } from "@/modules/account-deletion/pages/AccountDeletionPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/account-deletion/")({
  validateSearch: deletionSearch,
  staticData: { i18n: [["fr", ["accountDeletion"]]] },
  beforeLoad: () => loadNamespaces("fr", ["accountDeletion"]),
  loader: () => getDeletionState(),
  head: () => ({
    meta: [
      { title: "Supprimer votre compte - TimeCalendar" },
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
        lang="fr"
        state={Route.useLoaderData()}
        notice={Route.useSearch().notice}
      />
    </HomeLayout>
  )
}
