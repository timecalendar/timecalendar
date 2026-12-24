import { designLocales } from "@timecalendar/design/locales"
import enAbout from "./en/about.json"
import enAccount from "./en/account.json"
import enAccountDeletion from "./en/accountDeletion.json"
import enAssistant from "./en/assistant.json"
import enCalendar from "./en/calendar.json"
import enCommon from "./en/common.json"
import enHome from "./en/home.json"
import enMockups from "./en/mockups.json"
import enPrivacyPolicy from "./en/privacyPolicy.json"
import enSchool from "./en/school.json"
import enSupport from "./en/support.json"
import frAbout from "./fr/about.json"
import frAccount from "./fr/account.json"
import frAccountDeletion from "./fr/accountDeletion.json"
import frAssistant from "./fr/assistant.json"
import frCalendar from "./fr/calendar.json"
import frCommon from "./fr/common.json"
import frHome from "./fr/home.json"
import frMockups from "./fr/mockups.json"
import frPrivacyPolicy from "./fr/privacyPolicy.json"
import frSchool from "./fr/school.json"
import frSupport from "./fr/support.json"

/**
 * The bundled translation catalogs: one namespace per feature module under
 * `src/modules/`, `common` for the shared chrome (navigation, footer, error
 * and loading states) and `design`, which `@timecalendar/design` ships for its
 * own components. French is the reference locale; every other
 * locale carries exactly its keys (see `parity.test.ts`).
 */
export const REFERENCE_LANGUAGE = "fr"

export const SUPPORTED_LANGUAGES = ["fr", "en"] as const

export type Language = (typeof SUPPORTED_LANGUAGES)[number]

const fr = {
  common: frCommon,
  about: frAbout,
  account: frAccount,
  accountDeletion: frAccountDeletion,
  assistant: frAssistant,
  calendar: frCalendar,
  design: designLocales.fr,
  home: frHome,
  mockups: frMockups,
  privacyPolicy: frPrivacyPolicy,
  school: frSchool,
  support: frSupport,
}

export type Namespace = keyof typeof fr

const en: Record<Namespace, object> = {
  common: enCommon,
  about: enAbout,
  account: enAccount,
  accountDeletion: enAccountDeletion,
  assistant: enAssistant,
  calendar: enCalendar,
  design: designLocales.en,
  home: enHome,
  mockups: enMockups,
  privacyPolicy: enPrivacyPolicy,
  school: enSchool,
  support: enSupport,
}

export const NAMESPACES = Object.keys(fr) as Namespace[]

export const DEFAULT_NAMESPACE = "common" satisfies Namespace

/** The reference catalogs, whose shape types every `t()` key. */
export const referenceResources = fr

export const resources: Record<Language, Record<Namespace, object>> = {
  fr,
  en,
}
