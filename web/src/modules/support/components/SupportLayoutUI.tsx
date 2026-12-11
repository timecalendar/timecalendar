import type { PropsWithChildren } from "react"
import { useTranslation } from "react-i18next"
import { DocumentLayout } from "@/modules/shared/components/layouts/DocumentLayout"
import {
  SUPPORT_PATHS,
  type SupportLanguage,
} from "@/modules/support/constants"

export type SupportLayoutUIProps = PropsWithChildren<{
  lang: SupportLanguage
  sections: ReadonlyArray<{ id: string; title: string }>
}>

/** The help page's document frame: title, intro, language switch, contents. */
export function SupportLayoutUI({
  lang,
  sections,
  children,
}: SupportLayoutUIProps) {
  const { t } = useTranslation("support", { lng: lang })
  const otherLang: SupportLanguage = lang === "fr" ? "en" : "fr"

  return (
    <DocumentLayout
      lang={lang}
      title={t("layout.title")}
      intro={t("layout.intro")}
      switchTo={{
        to: SUPPORT_PATHS[otherLang],
        lang: otherLang,
        label: t("layout.switchLanguage"),
      }}
      contents={{ label: t("layout.contents"), sections }}
    >
      {children}
    </DocumentLayout>
  )
}
