import { SupportContentUI } from "@/modules/support/components/SupportContentUI"
import { SupportLayoutUI } from "@/modules/support/components/SupportLayoutUI"
import {
  SUPPORT_SECTIONS,
  type SupportLanguage,
} from "@/modules/support/constants"

export type SupportPageProps = { lang: SupportLanguage }

/** The help and support page in one language. */
export function SupportPage({ lang }: SupportPageProps) {
  return (
    <SupportLayoutUI lang={lang} sections={SUPPORT_SECTIONS[lang]}>
      <SupportContentUI lang={lang} />
    </SupportLayoutUI>
  )
}
