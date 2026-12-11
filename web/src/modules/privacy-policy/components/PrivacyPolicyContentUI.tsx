import { OverviewUI } from "@/modules/privacy-policy/components/OverviewUI"
import { ProcessingUI } from "@/modules/privacy-policy/components/ProcessingUI"
import { RightsUI } from "@/modules/privacy-policy/components/RightsUI"
import { ServerDataUI } from "@/modules/privacy-policy/components/ServerDataUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

export type PrivacyPolicyContentUIProps = { lang: PrivacyPolicyLanguage }

/** The privacy policy's sections, in the page's language. */
export function PrivacyPolicyContentUI({ lang }: PrivacyPolicyContentUIProps) {
  return (
    <>
      <OverviewUI lang={lang} />
      <ServerDataUI lang={lang} />
      <ProcessingUI lang={lang} />
      <RightsUI lang={lang} />
    </>
  )
}
