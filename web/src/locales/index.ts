import { designLocales } from "@timecalendar/design/locales"
import type frAbout from "./fr/about.json"
import type frAccount from "./fr/account.json"
import type frAccountDeletion from "./fr/accountDeletion.json"
import type frAssistant from "./fr/assistant.json"
import type frCalendar from "./fr/calendar.json"
import frCommon from "./fr/common.json"
import type frHome from "./fr/home.json"
import type frMockups from "./fr/mockups.json"
import type frPrivacyPolicy from "./fr/privacyPolicy.json"
import type frSchool from "./fr/school.json"
import type frSupport from "./fr/support.json"

/**
 * The translation catalogs: one namespace per feature module under
 * `src/modules/`, `common` for the shared chrome (navigation, footer, error
 * and loading states) and `design`, which `@timecalendar/design` ships for its
 * own components. French is the reference locale; every other locale carries
 * exactly its keys (see `parity.test.ts`).
 *
 * Only `fr/common` and `fr/design` are bundled synchronously in the root entry;
 * all other namespaces and English catalogs are split into route-loaded chunks.
 */
export const REFERENCE_LANGUAGE = "fr"

export const SUPPORTED_LANGUAGES = ["fr", "en"] as const

export type Language = (typeof SUPPORTED_LANGUAGES)[number]

/** The reference catalogs, whose shape types every `t()` key. */
export type ReferenceResources = {
  common: typeof frCommon
  about: typeof frAbout
  account: typeof frAccount
  accountDeletion: typeof frAccountDeletion
  assistant: typeof frAssistant
  calendar: typeof frCalendar
  design: typeof designLocales.fr
  home: typeof frHome
  mockups: typeof frMockups
  privacyPolicy: typeof frPrivacyPolicy
  school: typeof frSchool
  support: typeof frSupport
}

export type Namespace = keyof ReferenceResources

export const NAMESPACES = [
  "common",
  "about",
  "account",
  "accountDeletion",
  "assistant",
  "calendar",
  "design",
  "home",
  "mockups",
  "privacyPolicy",
  "school",
  "support",
] as const satisfies readonly Namespace[]

export const DEFAULT_NAMESPACE = "common" satisfies Namespace

/** Synchronous root resources: only shared French chrome. */
export const initialResources = {
  fr: {
    common: frCommon,
    design: designLocales.fr,
  },
}

const LOCALE_LOADERS: Record<
  Language,
  Record<Namespace, () => Promise<object>>
> = {
  fr: {
    common: () => Promise.resolve(frCommon),
    design: () => Promise.resolve(designLocales.fr),
    about: () => import("./fr/about.json").then((m) => m.default),
    account: () => import("./fr/account.json").then((m) => m.default),
    accountDeletion: () =>
      import("./fr/accountDeletion.json").then((m) => m.default),
    assistant: () => import("./fr/assistant.json").then((m) => m.default),
    calendar: () => import("./fr/calendar.json").then((m) => m.default),
    home: () => import("./fr/home.json").then((m) => m.default),
    mockups: () => import("./fr/mockups.json").then((m) => m.default),
    privacyPolicy: () =>
      import("./fr/privacyPolicy.json").then((m) => m.default),
    school: () => import("./fr/school.json").then((m) => m.default),
    support: () => import("./fr/support.json").then((m) => m.default),
  },
  en: {
    common: () => import("./en/common.json").then((m) => m.default),
    design: () => Promise.resolve(designLocales.en),
    about: () => import("./en/about.json").then((m) => m.default),
    account: () => import("./en/account.json").then((m) => m.default),
    accountDeletion: () =>
      import("./en/accountDeletion.json").then((m) => m.default),
    assistant: () => import("./en/assistant.json").then((m) => m.default),
    calendar: () => import("./en/calendar.json").then((m) => m.default),
    home: () => import("./en/home.json").then((m) => m.default),
    mockups: () => import("./en/mockups.json").then((m) => m.default),
    privacyPolicy: () =>
      import("./en/privacyPolicy.json").then((m) => m.default),
    school: () => import("./en/school.json").then((m) => m.default),
    support: () => import("./en/support.json").then((m) => m.default),
  },
}

export const loadLocaleNamespace = (
  language: Language,
  namespace: Namespace,
): Promise<object> => LOCALE_LOADERS[language][namespace]()
