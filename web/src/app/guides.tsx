import { createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { HomeLayout } from "@/components/layouts/HomeLayout"
import { ImportGuidesPage } from "@/modules/guides/pages/ImportGuidesPage"

export const Route = createFileRoute("/guides")({
  staticData: { i18n: [["fr", ["assistant", "home"]]] },
  beforeLoad: () => loadNamespaces("fr", ["assistant", "home"]),
  head: () => ({
    meta: [
      { title: "Guides d'import iCal - TimeCalendar" },
      {
        name: "description",
        content:
          "Suivez nos guides étape par étape pour exporter votre emploi du temps depuis ADE, Celcat, Hyperplanning ou tout autre intranet au format iCal et l'importer dans TimeCalendar.",
      },
    ],
  }),
  component: GuidesRoute,
})

function GuidesRoute() {
  return (
    <HomeLayout>
      <ImportGuidesPage />
    </HomeLayout>
  )
}
