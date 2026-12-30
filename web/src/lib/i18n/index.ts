import i18next from "i18next"
import ICU from "i18next-icu"
import { initReactI18next } from "react-i18next"
import {
  DEFAULT_NAMESPACE,
  NAMESPACES,
  REFERENCE_LANGUAGE,
  SUPPORTED_LANGUAGES,
  initialResources,
  loadLocaleNamespace,
  type Language,
  type Namespace,
} from "@/locales"

/**
 * The app-wide i18next instance. Messages use ICU syntax (`{name}`,
 * `{count, plural, one {…} other {…}}`) through i18next-icu.
 *
 * Shared French chrome (`common` and `design`) initialises synchronously at
 * import. Route-specific and English catalogs are loaded via `loadNamespaces`
 * in each route's `beforeLoad` (and awaited during SSR hydration) so the server
 * render, hydration and client navigation all see translated text without a
 * loading flash or hydration mismatch.
 */
export const i18n = i18next.createInstance()

void i18n
  .use(ICU)
  .use(initReactI18next)
  .init({
    resources: initialResources,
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

const inFlight = new Map<string, Promise<void>>()

/**
 * Ensures the given namespaces are registered for `language` before a route
 * renders. Idempotent and deduplicates concurrent loads for the same pair.
 */
export async function loadNamespaces(
  language: Language,
  namespaces: readonly Namespace[],
): Promise<void> {
  const pending: Promise<void>[] = []
  for (const ns of namespaces) {
    if (i18n.hasResourceBundle(language, ns)) continue
    const key = `${language}:${ns}`
    let task = inFlight.get(key)
    if (!task) {
      task = loadLocaleNamespace(language, ns)
        .then((bundle) => {
          i18n.addResourceBundle(language, ns, bundle, true, false)
        })
        .finally(() => {
          inFlight.delete(key)
        })
      inFlight.set(key, task)
    }
    pending.push(task)
  }
  if (pending.length > 0) await Promise.all(pending)
}

export default i18n
