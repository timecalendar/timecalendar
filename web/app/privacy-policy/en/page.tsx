import type { Metadata } from "next"
import { HomeLayout } from "modules/shared/components/layouts/HomeLayout"
import { PRIVACY_POLICY_PATHS } from "modules/privacy-policy/components"
import { PrivacyPolicyEn } from "modules/privacy-policy/PrivacyPolicyEn"

export const metadata: Metadata = {
  title: "Privacy policy - TimeCalendar",
  description:
    "The data TimeCalendar processes, where it is hosted and how to exercise your rights.",
  alternates: {
    canonical: PRIVACY_POLICY_PATHS.en,
    languages: { fr: PRIVACY_POLICY_PATHS.fr, en: PRIVACY_POLICY_PATHS.en },
  },
}

const PrivacyPolicyEnPage = () => (
  <HomeLayout>
    <PrivacyPolicyEn />
  </HomeLayout>
)

export default PrivacyPolicyEnPage
