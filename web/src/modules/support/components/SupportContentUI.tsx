import { AccountHelpUI } from "@/modules/support/components/AccountHelpUI"
import { FeedbackUI } from "@/modules/support/components/FeedbackUI"
import { GettingStartedUI } from "@/modules/support/components/GettingStartedUI"
import { TroubleshootingUI } from "@/modules/support/components/TroubleshootingUI"
import type { SupportLanguage } from "@/modules/support/constants"

export type SupportContentUIProps = {
  lang: SupportLanguage
  /** Whether the page describes the optional account. */
  withAccount: boolean
}

/** The help page's sections, in the page's language. */
export function SupportContentUI({ lang, withAccount }: SupportContentUIProps) {
  return (
    <>
      <GettingStartedUI lang={lang} withAccount={withAccount} />
      <TroubleshootingUI lang={lang} />
      {withAccount && <AccountHelpUI lang={lang} />}
      <FeedbackUI lang={lang} />
    </>
  )
}
