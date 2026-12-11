import { createFileRoute } from "@tanstack/react-router"
import { siteUrl } from "@/lib/env"
import { canonicalLinks } from "@/lib/seo"
import { SUPPORT_PATHS } from "@/modules/support/constants"
import { SupportPage } from "@/modules/support/pages/SupportPage"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"

export const Route = createFileRoute("/support/en")({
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
      <SupportPage lang="en" />
    </HomeLayout>
  )
}
