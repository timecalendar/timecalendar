import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
import { SupportContentUI } from "@/modules/support/components/SupportContentUI"
import { SupportLayoutUI } from "@/modules/support/components/SupportLayoutUI"
import {
  type SupportLanguage,
  supportSections,
  type SupportTopics,
} from "@/modules/support/constants"

export type SupportPageProps = Partial<SupportTopics> & {
  lang: SupportLanguage
}

/** The help and support page in one language. */
export function SupportPage({
  lang,
  withAccount = accountTextsArePublic(),
  withRepeat = false,
}: SupportPageProps) {
  const topics = { withAccount, withRepeat }
  return (
    <SupportLayoutUI lang={lang} sections={supportSections(lang, topics)}>
      <SupportContentUI lang={lang} {...topics} />
    </SupportLayoutUI>
  )
}
