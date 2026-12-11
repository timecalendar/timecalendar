import type { PropsWithChildren } from "react"
import { useTranslation } from "react-i18next"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type {
  SupportLanguage,
  SupportSectionKey,
} from "@/modules/support/constants"

export type SupportSectionUIProps = PropsWithChildren<{
  lang: SupportLanguage
  section: SupportSectionKey
}>

/** One anchored section of the help page, titled from the catalog. */
export function SupportSectionUI({
  lang,
  section,
  children,
}: SupportSectionUIProps) {
  const { t } = useTranslation("support", { lng: lang })
  return (
    <SectionUI
      id={t(`sections.${section}.id`)}
      title={t(`sections.${section}.title`)}
    >
      {children}
    </SectionUI>
  )
}
