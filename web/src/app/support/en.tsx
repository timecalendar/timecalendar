import { createFileRoute } from "@tanstack/react-router"
import { siteUrl } from "@/lib/env"
import { loadNamespaces } from "@/lib/i18n"
import { canonicalLinks } from "@/lib/seo"
import { readIsRepeatOffered } from "@/modules/calendar/data/repeatServerFns"
import { SUPPORT_PATHS } from "@/modules/support/constants"
import { SupportPage } from "@/modules/support/pages/SupportPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/support/en")({
  staticData: { i18n: [["en", ["support"]]] },
  beforeLoad: () => loadNamespaces("en", ["support"]),
  // The page never waits long, and tells of nothing that it is not sure of.
  loader: () => readIsRepeatOffered().catch(() => false),
  head: () => ({
    meta: [
      { title: "Help and support - TimeCalendar" },
      {
        name: "description",
        content:
          "Import your school timetable, fix update or notification problems, report a bug and contact TimeCalendar.",
      },
    ],
    links: canonicalLinks(siteUrl(SUPPORT_PATHS.en), {
      fr: siteUrl(SUPPORT_PATHS.fr),
      en: siteUrl(SUPPORT_PATHS.en),
    }),
  }),
  component: Page,
})

function Page() {
  return (
    <HomeLayout>
      <SupportPage lang="en" withRepeat={Route.useLoaderData()} />
    </HomeLayout>
  )
}
