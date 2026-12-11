import i18next from "i18next"
import ICU from "i18next-icu"
import { initReactI18next } from "react-i18next"
import {
  DEFAULT_NAMESPACE,
  NAMESPACES,
  REFERENCE_LANGUAGE,
  SUPPORTED_LANGUAGES,
  resources,
} from "@/locales"

/**
 * The app-wide i18next instance. Messages use ICU syntax (`{name}`,
 * `{count, plural, one {…} other {…}}`) through i18next-icu.
 *
 * The catalogs are bundled and the instance initialises synchronously at
 * import, so the server render, Vitest, Storybook and the first client render
 * all see translated text without a loading flash. Importing this module for
 * its side effect is enough for `useTranslation` to work anywhere.
 */
export const i18n = i18next.createInstance()

void i18n
  .use(ICU)
  .use(initReactI18next)
  .init({
    resources,
    lng: REFERENCE_LANGUAGE,
    fallbackLng: REFERENCE_LANGUAGE,
    supportedLngs: SUPPORTED_LANGUAGES,
    ns: NAMESPACES,
    defaultNS: DEFAULT_NAMESPACE,
    initAsync: false,
    // React escapes rendered text already.
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  })

export default i18n
