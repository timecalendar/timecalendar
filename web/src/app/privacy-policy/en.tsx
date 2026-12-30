import { createFileRoute } from "@tanstack/react-router"
import { siteUrl } from "@/lib/env"
import { loadNamespaces } from "@/lib/i18n"
import { canonicalLinks } from "@/lib/seo"
import { PRIVACY_POLICY_PATHS } from "@/modules/privacy-policy/constants"
import { PrivacyPolicyPage } from "@/modules/privacy-policy/pages/PrivacyPolicyPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/privacy-policy/en")({
  staticData: { i18n: [["en", ["privacyPolicy", "home"]]] },
  beforeLoad: () => loadNamespaces("en", ["privacyPolicy", "home"]),
  head: () => ({
    meta: [
      { title: "Privacy policy - TimeCalendar" },
      {
        name: "description",
        content:
          "The data TimeCalendar processes, where it is hosted and how to exercise your rights.",
      },
    ],
    links: canonicalLinks(siteUrl(PRIVACY_POLICY_PATHS.en), {
      fr: siteUrl(PRIVACY_POLICY_PATHS.fr),
      en: siteUrl(PRIVACY_POLICY_PATHS.en),
    }),
  }),
  component: Page,
})

function Page() {
  return (
    <HomeLayout>
      <PrivacyPolicyPage lang="en" />
    </HomeLayout>
  )
}
