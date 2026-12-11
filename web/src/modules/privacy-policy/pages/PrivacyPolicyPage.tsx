import { PrivacyPolicyEnUI } from "@/modules/privacy-policy/components/en/PrivacyPolicyEnUI"
import { PrivacyPolicyFrUI } from "@/modules/privacy-policy/components/fr/PrivacyPolicyFrUI"
import { PrivacyPolicyLayoutUI } from "@/modules/privacy-policy/components/PrivacyPolicyLayoutUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

export type PrivacyPolicyPageProps = { lang: PrivacyPolicyLanguage }

/** The privacy policy in one language. */
export function PrivacyPolicyPage({ lang }: PrivacyPolicyPageProps) {
  return (
    <PrivacyPolicyLayoutUI lang={lang}>
      {lang === "fr" ? <PrivacyPolicyFrUI /> : <PrivacyPolicyEnUI />}
    </PrivacyPolicyLayoutUI>
  )
}
