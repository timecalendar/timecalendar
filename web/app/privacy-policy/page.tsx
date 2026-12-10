import type { Metadata } from "next"
import { HomeLayout } from "modules/shared/components/layouts/HomeLayout"
import { PRIVACY_POLICY_PATHS } from "modules/privacy-policy/components"
import { PrivacyPolicyFr } from "modules/privacy-policy/PrivacyPolicyFr"

export const metadata: Metadata = {
  title: "Politique de confidentialité - TimeCalendar",
  description:
    "Les données que TimeCalendar traite, où elles sont hébergées et comment exercer vos droits.",
  alternates: {
    canonical: PRIVACY_POLICY_PATHS.fr,
    languages: { fr: PRIVACY_POLICY_PATHS.fr, en: PRIVACY_POLICY_PATHS.en },
  },
}

const PrivacyPolicyPage = () => (
  <HomeLayout>
    <PrivacyPolicyFr />
  </HomeLayout>
)

export default PrivacyPolicyPage
