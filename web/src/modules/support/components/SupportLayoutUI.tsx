import type { PropsWithChildren } from "react"
import { DocumentLayout } from "@/modules/shared/components/layouts/DocumentLayout"
import {
  SUPPORT_PATHS,
  type SupportLanguage,
} from "@/modules/support/constants"

const copy = {
  fr: {
    title: "Aide et support",
    intro:
      "Tout ce qu’il faut pour importer votre emploi du temps dans TimeCalendar, résoudre les problèmes les plus courants et nous contacter.",
    switchLabel: "Read in English",
    contents: "Sommaire",
  },
  en: {
    title: "Help and support",
    intro:
      "Everything you need to import your timetable into TimeCalendar, fix the most common problems and get in touch.",
    switchLabel: "Lire en français",
    contents: "Contents",
  },
} as const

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
  const text = copy[lang]
  const otherLang: SupportLanguage = lang === "fr" ? "en" : "fr"

  return (
    <DocumentLayout
      lang={lang}
      title={text.title}
      intro={text.intro}
      switchTo={{
        to: SUPPORT_PATHS[otherLang],
        lang: otherLang,
        label: text.switchLabel,
      }}
      contents={{ label: text.contents, sections }}
    >
      {children}
    </DocumentLayout>
  )
}
