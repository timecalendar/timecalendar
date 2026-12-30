import { createFileRoute } from "@tanstack/react-router"
import { siteUrl } from "@/lib/env"
import { loadNamespaces } from "@/lib/i18n"
import { canonicalLinks } from "@/lib/seo"
import { readIsRepeatOffered } from "@/modules/calendar/data/repeatServerFns"
import { SUPPORT_PATHS } from "@/modules/support/constants"
import { SupportPage } from "@/modules/support/pages/SupportPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/support/")({
  staticData: { i18n: [["fr", ["support"]]] },
  beforeLoad: () => loadNamespaces("fr", ["support"]),
  // The page never waits long, and tells of nothing that it is not sure of.
  loader: () => readIsRepeatOffered().catch(() => false),
  head: () => ({
    meta: [
      { title: "Aide et support - TimeCalendar" },
      {
        name: "description",
        content:
          "Importer l’emploi du temps de votre établissement, résoudre un problème de mise à jour ou de notifications, signaler un bug et contacter TimeCalendar.",
      },
    ],
    links: canonicalLinks(siteUrl(SUPPORT_PATHS.fr), {
      fr: siteUrl(SUPPORT_PATHS.fr),
      en: siteUrl(SUPPORT_PATHS.en),
    }),
  }),
  component: Page,
})

function Page() {
  return (
    <HomeLayout>
      <SupportPage lang="fr" withRepeat={Route.useLoaderData()} />
    </HomeLayout>
  )
}
