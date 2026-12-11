export type SupportLanguage = "fr" | "en"

export const SUPPORT_PATHS = {
  fr: "/support",
  en: "/support/en",
} as const satisfies Record<SupportLanguage, string>

export const GITHUB_ISSUES_URL =
  "https://github.com/timecalendar/timecalendar/issues"

export const STATUS_URL = "https://status.timecalendar.app/"

/** The anchored sections of the help page, in page order, per language. */
export const SUPPORT_SECTIONS = {
  fr: [
    {
      id: "importer",
      title: "Importer l’emploi du temps de votre établissement",
    },
    { id: "mise-a-jour", title: "Mon emploi du temps ne se met pas à jour" },
    { id: "notifications", title: "Je ne reçois pas de notifications" },
    { id: "qr-code", title: "Le scan du QR code ne fonctionne pas" },
    { id: "version-4", title: "Passer de la version 3 à la version 4" },
    {
      id: "signaler",
      title: "Signaler un établissement manquant ou un bug",
    },
    { id: "contact", title: "Nous contacter" },
  ],
  en: [
    { id: "import", title: "Import your school timetable" },
    { id: "updates", title: "My timetable doesn’t update" },
    { id: "notifications", title: "I don’t get notifications" },
    { id: "qr-code", title: "QR code scanning doesn’t work" },
    { id: "version-4", title: "Upgrading from version 3 to version 4" },
    { id: "report", title: "Report a missing school or a bug" },
    { id: "contact", title: "Contact us" },
  ],
} as const satisfies Record<
  SupportLanguage,
  ReadonlyArray<{ id: string; title: string }>
>
