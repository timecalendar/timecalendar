const PRIVACY_URLS = {
  fr: "https://timecalendar.app/privacy-policy",
  en: "https://timecalendar.app/privacy-policy/en",
} as const

export function privacyUrlForLanguage(language: string): string {
  return language.toLowerCase().startsWith("fr")
    ? PRIVACY_URLS.fr
    : PRIVACY_URLS.en
}
