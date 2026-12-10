import { fireEvent, render } from "@testing-library/react-native"
import { router } from "expo-router"

import { haptics } from "@/design"
import { SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { getString, remove } from "@/storage"
import { usePlatform } from "@/test-support/platform"

import { LanguageSettingsScreen } from "./language-settings-screen"

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true) },
  Stack: { Screen: () => null },
}))
jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn() },
}))

beforeEach(async () => {
  jest.clearAllMocks()
  remove(SETTINGS_KEYS.language)
  await i18n.changeLanguage("en")
})

describe("LanguageSettingsScreen", () => {
  usePlatform("ios")

  it.each([
    ["system", "Use device language"],
    ["fr", "Français"],
    ["en", "English"],
  ] as const)(
    "persists %s from the single native list",
    async (value, _label) => {
      const view = await render(<LanguageSettingsScreen />)
      await fireEvent.press(
        view.getByTestId(`settings-language-choice-${value}`),
      )
      expect(getString(SETTINGS_KEYS.language)).toBe(value)
      expect(
        view.getByTestId(`settings-language-choice-${value}`).props
          .accessibilityState.selected,
      ).toBe(true)
      expect(view.getAllByTestId("swiftui-form-scroll-owner")).toHaveLength(1)
    },
  )

  it("translates the mounted title and choices without losing selection", async () => {
    const view = await render(<LanguageSettingsScreen />)
    await fireEvent.press(view.getByTestId("settings-language-choice-fr"))
    expect(i18n.resolvedLanguage).toBe("fr")
    expect(
      view.getByTestId("settings-language-choice-fr").props.accessibilityState
        .selected,
    ).toBe(true)
    expect(view.getByText("Langue de l’appareil")).toBeOnTheScreen()
  })

  it("ticks and pops back on a real change, and stays on a re-pick", async () => {
    const view = await render(<LanguageSettingsScreen />)
    await fireEvent.press(view.getByTestId("settings-language-choice-system"))
    expect(haptics.selection).not.toHaveBeenCalled()
    expect(router.back).not.toHaveBeenCalled()

    await fireEvent.press(view.getByTestId("settings-language-choice-en"))
    expect(haptics.selection).toHaveBeenCalledTimes(1)
    expect(router.back).toHaveBeenCalledTimes(1)
  })
})
