import { AccountHelpUI } from "@/modules/support/components/AccountHelpUI"
import { FeedbackUI } from "@/modules/support/components/FeedbackUI"
import { GettingStartedUI } from "@/modules/support/components/GettingStartedUI"
import { RepeatHelpUI } from "@/modules/support/components/RepeatHelpUI"
import { TroubleshootingUI } from "@/modules/support/components/TroubleshootingUI"
import type {
  SupportLanguage,
  SupportTopics,
} from "@/modules/support/constants"

export type SupportContentUIProps = SupportTopics & { lang: SupportLanguage }

/** The help page's sections, in the page's language. */
export function SupportContentUI({
  lang,
  withAccount,
  withRepeat,
}: SupportContentUIProps) {
  return (
    <>
      <GettingStartedUI lang={lang} withAccount={withAccount} />
      <TroubleshootingUI lang={lang} />
      {withRepeat && <RepeatHelpUI lang={lang} />}
      {withAccount && <AccountHelpUI lang={lang} />}
      <FeedbackUI lang={lang} />
    </>
  )
}
