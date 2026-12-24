import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import { SupportContentUI } from "@/modules/support/components/SupportContentUI"
import { SupportLayoutUI } from "@/modules/support/components/SupportLayoutUI"
import {
  type SupportLanguage,
  supportSections,
} from "@/modules/support/constants"

export type SupportPageProps = {
  lang: SupportLanguage
  /** Whether the answers about the account are shown. */
  withAccount?: boolean
}

/** The help and support page in one language. */
export function SupportPage({
  lang,
  withAccount = accountTextsArePublic(),
}: SupportPageProps) {
  return (
    <SupportLayoutUI lang={lang} sections={supportSections(lang, withAccount)}>
      <SupportContentUI lang={lang} withAccount={withAccount} />
    </SupportLayoutUI>
  )
}
