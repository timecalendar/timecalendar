import { designLocales } from "@timecalendar/design/locales"
import type { i18n as I18nInstance } from "i18next"
import {
  NAMESPACES,
  SUPPORTED_LANGUAGES,
  type Language,
  type Namespace,
} from "@/locales"
import enAbout from "@/locales/en/about.json"
import enAccount from "@/locales/en/account.json"
import enAccountDeletion from "@/locales/en/accountDeletion.json"
import enAssistant from "@/locales/en/assistant.json"
import enCalendar from "@/locales/en/calendar.json"
import enCommon from "@/locales/en/common.json"
import enHome from "@/locales/en/home.json"
import enMockups from "@/locales/en/mockups.json"
import enPrivacyPolicy from "@/locales/en/privacyPolicy.json"
import enSchool from "@/locales/en/school.json"
import enSupport from "@/locales/en/support.json"
import frAbout from "@/locales/fr/about.json"
import frAccount from "@/locales/fr/account.json"
import frAccountDeletion from "@/locales/fr/accountDeletion.json"
import frAssistant from "@/locales/fr/assistant.json"
import frCalendar from "@/locales/fr/calendar.json"
import frCommon from "@/locales/fr/common.json"
import frHome from "@/locales/fr/home.json"
import frMockups from "@/locales/fr/mockups.json"
import frPrivacyPolicy from "@/locales/fr/privacyPolicy.json"
import frSchool from "@/locales/fr/school.json"
import frSupport from "@/locales/fr/support.json"

/** All translation catalogs loaded synchronously for Vitest and Storybook. */
export const allResources: Record<Language, Record<Namespace, object>> = {
  fr: {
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
  },
  en: {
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
  },
}

/** Registers every catalog synchronously on `instance` for tests and stories. */
export function registerAllLocales(instance: I18nInstance) {
  for (const language of SUPPORTED_LANGUAGES) {
    for (const ns of NAMESPACES) {
      instance.addResourceBundle(
        language,
        ns,
        allResources[language][ns],
        true,
        false,
      )
    }
  }
}
