import i18next, { type I18nFormatModule } from "i18next"
import ICU, { type IcuInstance } from "i18next-icu"
import { initReactI18next } from "react-i18next"
import {
  DEFAULT_NAMESPACE,
  NAMESPACES,
  REFERENCE_LANGUAGE,
  SUPPORTED_LANGUAGES,
  resources,
} from "@/locales"

type IcuWithParse = Omit<IcuInstance, "type"> &
  I18nFormatModule & {
    parse: (
      res: unknown,
      options: Record<string, unknown> | undefined,
      lng: string,
      ns: string,
      key: string,
      info: unknown,
    ) => string
  }

/**
 * Wraps `i18next-icu` with a plain-string fast path: any message without `{`
 * (and without escaped `''`) has no ICU syntax and bypasses `IntlMessageFormat`
 * parsing and formatting completely.
 */
export function createFastIcu(): IcuWithParse {
  const icu = new ICU() as unknown as IcuWithParse
  const parseIcu = icu.parse.bind(icu)
  icu.parse = (res, options, lng, ns, key, info) => {
    if (typeof res === "string" && !res.includes("{") && !res.includes("''")) {
      return res
    }
    return parseIcu(res, options, lng, ns, key, info)
  }
  return icu
}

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
  .use(createFastIcu())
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
