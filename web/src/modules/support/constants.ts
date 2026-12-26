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
  | "repeat"

/** What the page tells of, beside what every student has. */
export type SupportTopics = {
  /** The optional account. */
  withAccount: boolean
  /** Events that repeat, where the website offers them. */
  withRepeat: boolean
}

const sectionKeys = ({
  withAccount,
  withRepeat,
}: SupportTopics): SupportSectionKey[] =>
  SUPPORT_SECTION_KEYS.flatMap((key) =>
    key === "version4"
      ? [
          ...(withRepeat ? (["repeat"] as const) : []),
          ...(withAccount ? ACCOUNT_SECTION_KEYS : []),
          key,
        ]
      : [key],
  )

/** Each section's anchor and title in one language, from the `support` catalogs. */
export const supportSections = (
  lang: SupportLanguage,
  topics: SupportTopics,
) => {
  const t = i18n.getFixedT(lang, "support")
  return sectionKeys(topics).map((key) => ({
    id: t(`sections.${key}.id`),
    title: t(`sections.${key}.title`),
  }))
}
