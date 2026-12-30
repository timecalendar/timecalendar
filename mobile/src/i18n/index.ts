import { createInstance } from "i18next"
import { initReactI18next } from "react-i18next"

// Import the pure store module directly (not the feature barrel) — the barrel
// re-exports hooks.ts, which imports this i18n instance; going through it would
// close a cycle (@/i18n → prefs barrel → hooks → @/i18n). The store imports
// @/storage + the detect-locale leaf only, so @/i18n → store is cycle-free (D5).
import { getInitialLocale } from "@/features/settings/prefs/store"

import type { SupportedLocale } from "./detect-locale"
import type enCatalog from "./locales/en.json"
import type frCatalog from "./locales/fr.json"

// D5 — FR/EN key parity enforced at compile time. EN is the canonical key set
// (the typed-key augmentation in i18next.d.ts derives from it). The shared
// value type demands every EN key *and* every FR key on each catalog, so a
// missing or extra FR key is a `tsc` error in one direction or the other — the
// catalogs can never silently drift apart, and no key-as-fallback at runtime.
type Catalog = Record<keyof typeof enCatalog, string> &
  Record<keyof typeof frCatalog, string>

// Load only the active locale JSON synchronously at boot (~120–130 KB saved);
// the non-active locale loads synchronously via require() on first language
// switch or getFixedT() call.
function loadLocaleCatalog(locale: SupportedLocale): Catalog {
  if (locale === "fr") {
    return require("./locales/fr.json") as Catalog
  }
  return require("./locales/en.json") as Catalog
}

function targetLocaleForTag(tag: string | undefined): SupportedLocale {
  return typeof tag === "string" && tag.toLowerCase().startsWith("fr")
    ? "fr"
    : "en"
}

// One module-scoped instance, initialized synchronously from bundled catalogs
// (no network, no loading gate). initReactI18next registers it as
// react-i18next's default, so useTranslation() resolves it without a provider.
// keySeparator/nsSeparator false: a key is one flat dotted string, identical in
// code and catalog (D3).
const i18n = createInstance()
const initialLocale = getInitialLocale()

function ensureLocaleLoaded(locale: SupportedLocale): void {
  if (!i18n.hasResourceBundle(locale, "translation")) {
    i18n.addResourceBundle(
      locale,
      "translation",
      loadLocaleCatalog(locale),
      true,
      true,
    )
  }
}

void i18n.use(initReactI18next).init({
  resources: {
    [initialLocale]: { translation: loadLocaleCatalog(initialLocale) },
  },
  // Stored language preference if explicit ("fr"/"en"), else device detection
  // (getInitialLocale, a synchronous store read — MMKV is synchronous, matching
  // i18n's synchronous-init contract; D5).
  lng: initialLocale,
  fallbackLng: "en",
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  // We render already-localized from synchronous bundled catalogs, so suspense
  // buys nothing — and disabling it removes the latent crash-with-no-boundary
  // risk if catalog loading ever becomes async (the D3 file-splitting escape).
  react: { useSuspense: false },
})

const baseChangeLanguage = i18n.changeLanguage.bind(i18n)
i18n.changeLanguage = (lng, callback) => {
  ensureLocaleLoaded(targetLocaleForTag(lng))
  return baseChangeLanguage(lng, callback)
}

const baseGetFixedT = i18n.getFixedT.bind(i18n)
i18n.getFixedT = ((
  lng: Parameters<typeof i18n.getFixedT>[0],
  ns?: Parameters<typeof i18n.getFixedT>[1],
  keyPrefix?: Parameters<typeof i18n.getFixedT>[2],
) => {
  if (typeof lng === "string") {
    ensureLocaleLoaded(targetLocaleForTag(lng))
  } else if (Array.isArray(lng)) {
    for (const tag of lng) ensureLocaleLoaded(targetLocaleForTag(tag))
  } else {
    ensureLocaleLoaded("en")
  }
  return baseGetFixedT(lng as never, ns as never, keyPrefix as never)
}) as typeof i18n.getFixedT

export default i18n
