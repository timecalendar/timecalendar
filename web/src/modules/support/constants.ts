import { accountTextsArePublic } from "@timecalendar/client-core/published-texts"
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

/** The answers about the account, shown once its texts are public. */
export const ACCOUNT_SECTION_KEYS = ["lostNotes", "signIn", "deletion"] as const

export type SupportSectionKey =
  | (typeof SUPPORT_SECTION_KEYS)[number]
  | (typeof ACCOUNT_SECTION_KEYS)[number]

const sectionKeys = (withAccount: boolean): SupportSectionKey[] =>
  SUPPORT_SECTION_KEYS.flatMap((key) =>
    withAccount && key === "version4" ? [...ACCOUNT_SECTION_KEYS, key] : [key],
  )

/** Each section's anchor and title in one language, from the `support` catalogs. */
export const supportSections = (
  lang: SupportLanguage,
  withAccount: boolean = accountTextsArePublic(),
) => {
  const t = i18n.getFixedT(lang, "support")
  return sectionKeys(withAccount).map((key) => ({
    id: t(`sections.${key}.id`),
    title: t(`sections.${key}.title`),
  }))
}
