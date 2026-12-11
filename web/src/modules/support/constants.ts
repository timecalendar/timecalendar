import { i18n } from "@/lib/i18n"

export type SupportLanguage = "fr" | "en"

export const SUPPORT_PATHS = {
  fr: "/support",
  en: "/support/en",
} as const satisfies Record<SupportLanguage, string>

export const GITHUB_ISSUES_URL =
  "https://github.com/timecalendar/timecalendar/issues"

export const STATUS_URL = "https://status.timecalendar.app/"

/** The anchored sections of the help page, in page order. */
export const SUPPORT_SECTION_KEYS = [
  "import",
  "updates",
  "notifications",
  "qrCode",
  "version4",
  "report",
  "contact",
] as const

export type SupportSectionKey = (typeof SUPPORT_SECTION_KEYS)[number]

const sectionsIn = (lang: SupportLanguage) => {
  const t = i18n.getFixedT(lang, "support")
  return SUPPORT_SECTION_KEYS.map((key) => ({
    id: t(`sections.${key}.id`),
    title: t(`sections.${key}.title`),
  }))
}

/** Each section's anchor and title, per language, from the `support` catalogs. */
export const SUPPORT_SECTIONS = {
  fr: sectionsIn("fr"),
  en: sectionsIn("en"),
} as const satisfies Record<
  SupportLanguage,
  ReadonlyArray<{ id: string; title: string }>
>
