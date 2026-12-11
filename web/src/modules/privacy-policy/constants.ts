export type PrivacyPolicyLanguage = "fr" | "en"

export const PRIVACY_POLICY_PATHS = {
  fr: "/privacy-policy",
  en: "/privacy-policy/en",
} as const satisfies Record<PrivacyPolicyLanguage, string>

export const CONTACT_EMAIL = "hello@timecalendar.app"
