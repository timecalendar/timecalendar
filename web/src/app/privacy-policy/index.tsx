import { createFileRoute } from "@tanstack/react-router"
import { siteUrl } from "@/lib/env"
import { loadNamespaces } from "@/lib/i18n"
import { canonicalLinks } from "@/lib/seo"
import { PRIVACY_POLICY_PATHS } from "@/modules/privacy-policy/constants"
import { PrivacyPolicyPage } from "@/modules/privacy-policy/pages/PrivacyPolicyPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/privacy-policy/")({
  staticData: { i18n: [["fr", ["privacyPolicy", "home"]]] },
  beforeLoad: () => loadNamespaces("fr", ["privacyPolicy", "home"]),
  head: () => ({
    meta: [
      { title: "Politique de confidentialité - TimeCalendar" },
      {
        name: "description",
        content:
          "Les données que TimeCalendar traite, où elles sont hébergées et comment exercer vos droits.",
      },
    ],
    links: canonicalLinks(siteUrl(PRIVACY_POLICY_PATHS.fr), {
      fr: siteUrl(PRIVACY_POLICY_PATHS.fr),
      en: siteUrl(PRIVACY_POLICY_PATHS.en),
    }),
  }),
  component: Page,
})

function Page() {
  return (
    <HomeLayout>
      <PrivacyPolicyPage lang="fr" />
    </HomeLayout>
  )
}
