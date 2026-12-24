import {
  ACCOUNT_TEXTS_DATE,
  accountTextsArePublic,
} from "@timecalendar/client-core/published-texts"
import { PrivacyPolicyContentUI } from "@/modules/privacy-policy/components/PrivacyPolicyContentUI"
import { PrivacyPolicyLayoutUI } from "@/modules/privacy-policy/components/PrivacyPolicyLayoutUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

export type PrivacyPolicyPageProps = {
  lang: PrivacyPolicyLanguage
  /** The day the texts about the account appear. Empty: they do not. */
  accountTextsDate?: string
}

/** The privacy policy in one language. */
export function PrivacyPolicyPage({
  lang,
  accountTextsDate = ACCOUNT_TEXTS_DATE,
}: PrivacyPolicyPageProps) {
  return (
    <PrivacyPolicyLayoutUI lang={lang} accountTextsDate={accountTextsDate}>
      <PrivacyPolicyContentUI
        lang={lang}
        withAccount={accountTextsArePublic(accountTextsDate)}
      />
    </PrivacyPolicyLayoutUI>
  )
}
