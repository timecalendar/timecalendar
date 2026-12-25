import type { PropsWithChildren } from "react"
import { useTranslation } from "react-i18next"
import { DocumentLayout } from "@/components/layouts/DocumentLayout"
import { DELETION_PATHS, type DeletionLanguage } from "../constants"

export type DeletionLayoutUIProps = PropsWithChildren<{
  lang: DeletionLanguage
  /** Whether the page can do more than say where to write. */
  isOffered: boolean
}>

/** The page's document frame: title, intro and the other language. */
export function DeletionLayoutUI({
  lang,
  isOffered,
  children,
}: DeletionLayoutUIProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  const otherLang: DeletionLanguage = lang === "fr" ? "en" : "fr"
  return (
    <DocumentLayout
      lang={lang}
      title={t("layout.title")}
      intro={isOffered ? t("layout.intro") : undefined}
      switchTo={{
        to: DELETION_PATHS[otherLang],
        lang: otherLang,
        label: t("layout.switchLanguage"),
      }}
    >
      {children}
    </DocumentLayout>
  )
}
