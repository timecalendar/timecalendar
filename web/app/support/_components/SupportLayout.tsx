import Link from "next/link"
import type { PropsWithChildren } from "react"

export type SupportLanguage = "fr" | "en"

export const SUPPORT_PATHS: Record<SupportLanguage, string> = {
  fr: "/support",
  en: "/support/en",
}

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
    <div lang={lang} className="container mx-auto px-4 py-8">
      <div className="max-w-4xl mx-auto">
        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="text-3xl font-bold">{text.title}</h1>
          <Link
            href={SUPPORT_PATHS[otherLang]}
            hrefLang={otherLang}
            className="text-blue-600 hover:text-blue-800 underline"
          >
            {text.switchLabel}
          </Link>
        </div>
        <p className="mt-2 text-gray-700 leading-relaxed">{text.intro}</p>

        <nav
          aria-label={text.contents}
          className="mt-6 mb-8 rounded-lg border border-gray-200 bg-gray-50 p-4"
        >
          <h2 className="text-sm font-semibold uppercase text-gray-500">
            {text.contents}
          </h2>
          <ul className="mt-2 space-y-1">
            {sections.map(({ id, title }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="text-blue-600 hover:text-blue-800 underline"
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-8 text-gray-700 leading-relaxed">
          {children}
        </div>
      </div>
    </div>
  )
}

export function Steps({ children }: PropsWithChildren) {
  return <ol className="list-decimal ml-6 space-y-2">{children}</ol>
}

/** A label the reader sees in the app, set apart from the prose. */
export function Ui({ children }: PropsWithChildren) {
  return <strong className="font-semibold text-gray-900">{children}</strong>
}
