import { act, render } from "@testing-library/react-native"
import { useTranslation } from "react-i18next"
import { Text } from "react-native"

import i18n from "./index"
import en from "./locales/en.json"
import fr from "./locales/fr.json"

// Renders through the real i18next instance (initialized by jest/setup-i18n).
// A localized component calls t() for a known key under the default (en)
// locale; the assertion proves init + t() + catalog resolve end to end (the
// default instance, no provider) — the wiring is real, not just present (D8).
function Probe() {
  const { t } = useTranslation()
  return <Text>{t("home.tab.label")}</Text>
}

describe("i18n wiring", () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("en")
    })
  })

  it("renders a translated string, not the raw key", async () => {
    const { findByText, queryByText } = await render(<Probe />)

    expect(await findByText("Home")).toBeTruthy()
    expect(queryByText("home.tab.label")).toBeNull()
  })

  it("keeps English and French translation keys in parity", () => {
    expect(Object.keys(fr)).toEqual(Object.keys(en))
  })

  it("lazily loads the non-active locale on language switch and getFixedT", async () => {
    let isolated!: typeof i18n
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      isolated = (require("./index") as { default: typeof i18n }).default
    })
    expect(isolated.resolvedLanguage).toBe("en")
    expect(isolated.hasResourceBundle("en", "translation")).toBe(true)
    expect(isolated.hasResourceBundle("fr", "translation")).toBe(false)

    expect(isolated.getFixedT("fr")("home.tab.label")).toBe(
      fr["home.tab.label"],
    )
    expect(isolated.hasResourceBundle("fr", "translation")).toBe(true)

    const { findByText } = await render(<Probe />)
    expect(await findByText(en["home.tab.label"])).toBeTruthy()

    await act(async () => {
      await i18n.changeLanguage("fr")
    })
    expect(await findByText(fr["home.tab.label"])).toBeTruthy()

    await act(async () => {
      await i18n.changeLanguage("de")
    })
    expect(i18n.resolvedLanguage).toBe("en")
    expect(await findByText(en["home.tab.label"])).toBeTruthy()
  })
})
