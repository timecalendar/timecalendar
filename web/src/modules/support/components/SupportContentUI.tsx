import { FeedbackUI } from "@/modules/support/components/FeedbackUI"
import { GettingStartedUI } from "@/modules/support/components/GettingStartedUI"
import { TroubleshootingUI } from "@/modules/support/components/TroubleshootingUI"
import type { SupportLanguage } from "@/modules/support/constants"

export type SupportContentUIProps = { lang: SupportLanguage }

/** The help page's sections, in the page's language. */
export function SupportContentUI({ lang }: SupportContentUIProps) {
  return (
    <>
      <GettingStartedUI lang={lang} />
      <TroubleshootingUI lang={lang} />
      <FeedbackUI lang={lang} />
    </>
  )
}
