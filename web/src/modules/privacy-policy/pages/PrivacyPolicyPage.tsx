import { PrivacyPolicyContentUI } from "@/modules/privacy-policy/components/PrivacyPolicyContentUI"
import { PrivacyPolicyLayoutUI } from "@/modules/privacy-policy/components/PrivacyPolicyLayoutUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

export type PrivacyPolicyPageProps = { lang: PrivacyPolicyLanguage }

/** The privacy policy in one language. */
export function PrivacyPolicyPage({ lang }: PrivacyPolicyPageProps) {
  return (
    <PrivacyPolicyLayoutUI lang={lang}>
      <PrivacyPolicyContentUI lang={lang} />
    </PrivacyPolicyLayoutUI>
  )
}
