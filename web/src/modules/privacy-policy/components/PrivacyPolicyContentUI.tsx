import { AccountDataUI } from "@/modules/privacy-policy/components/AccountDataUI"
import { DiagnosticsUI } from "@/modules/privacy-policy/components/DiagnosticsUI"
import { OverviewUI } from "@/modules/privacy-policy/components/OverviewUI"
import { ProcessingUI } from "@/modules/privacy-policy/components/ProcessingUI"
import { RetentionUI } from "@/modules/privacy-policy/components/RetentionUI"
import { RightsUI } from "@/modules/privacy-policy/components/RightsUI"
import { ServerDataUI } from "@/modules/privacy-policy/components/ServerDataUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

export type PrivacyPolicyContentUIProps = {
  lang: PrivacyPolicyLanguage
  /** Whether the policy describes the optional account. */
  withAccount: boolean
}

/** The privacy policy's sections, in the page's language. */
export function PrivacyPolicyContentUI({
  lang,
  withAccount,
}: PrivacyPolicyContentUIProps) {
  return (
    <>
      <OverviewUI lang={lang} withAccount={withAccount} />
      <ServerDataUI lang={lang} withAccount={withAccount} />
      {withAccount && <AccountDataUI lang={lang} />}
      <DiagnosticsUI lang={lang} withAccount={withAccount} />
      <ProcessingUI lang={lang} withAccount={withAccount} />
      <RetentionUI lang={lang} withAccount={withAccount} />
      <RightsUI lang={lang} withAccount={withAccount} />
    </>
  )
}
