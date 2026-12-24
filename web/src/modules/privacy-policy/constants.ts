export type PrivacyPolicyLanguage = "fr" | "en"

export const PRIVACY_POLICY_PATHS = {
  fr: "/privacy-policy",
  en: "/privacy-policy/en",
} as const satisfies Record<PrivacyPolicyLanguage, string>

export const CONTACT_EMAIL = "hello@timecalendar.app"

/** The public page that deletes an account without the app. */
export const ACCOUNT_DELETION_URL = "https://timecalendar.app/account-deletion"
