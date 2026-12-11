import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import i18next from "i18next"
import ICU from "i18next-icu"
import { initReactI18next } from "react-i18next"
import { afterEach } from "vitest"
import { designLocales } from "../locales"

// The components read the `design` namespace through `useTranslation`, so
// tests render the French reference catalog, as the app does by default.
void i18next
  .use(ICU)
  .use(initReactI18next)
  .init({
    resources: { fr: { design: designLocales.fr } },
    lng: "fr",
    ns: ["design"],
    defaultNS: "design",
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  })

afterEach(() => {
  cleanup()
})
