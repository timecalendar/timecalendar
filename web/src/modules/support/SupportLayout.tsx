import Box from "@mui/material/Box"
import type { PropsWithChildren } from "react"
import { DocumentLayout } from "@/modules/shared/components/layouts/DocumentLayout"

export type SupportLanguage = "fr" | "en"

export const SUPPORT_PATHS = {
  fr: "/support",
  en: "/support/en",
} as const satisfies Record<SupportLanguage, string>

export const GITHUB_ISSUES_URL =
  "https://github.com/timecalendar/timecalendar/issues"

export const STATUS_URL = "https://status.timecalendar.app/"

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

export function SupportLayout({
  lang,
  sections,
  children,
}: PropsWithChildren<{
  lang: SupportLanguage
  sections: ReadonlyArray<{ id: string; title: string }>
}>) {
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

export function Steps({ children }: PropsWithChildren) {
  return (
    <Box
      component="ol"
      sx={{ m: 0, pl: 6, display: "grid", gap: 2, listStyleType: "decimal" }}
    >
      {children}
    </Box>
  )
}

/** A label the reader sees in the app, set apart from the prose. */
export function Ui({ children }: PropsWithChildren) {
  return (
    <Box component="strong" sx={{ fontWeight: 650, color: "fg.default" }}>
      {children}
    </Box>
  )
}
