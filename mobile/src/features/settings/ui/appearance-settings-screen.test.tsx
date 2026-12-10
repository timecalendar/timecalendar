import { act, fireEvent, render } from "@testing-library/react-native"
import { router } from "expo-router"

import { haptics } from "@/design"
import { SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { getString, remove, setString } from "@/storage"
import { usePlatform } from "@/test-support/platform"

import AppearanceSettingsScreen from "./appearance-settings-screen"

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: { Screen: () => null },
}))

jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn() },
}))

const mockPush = router.push as jest.Mock

beforeEach(async () => {
  remove(SETTINGS_KEYS.theme)
  remove(SETTINGS_KEYS.language)
  remove(SETTINGS_KEYS.startupTab)
  mockPush.mockReset()
  jest.mocked(haptics.selection).mockClear()
  await i18n.changeLanguage("en")
})

describe("AppearanceSettingsScreen on iOS", () => {
  usePlatform("ios")

  it.each(["system", "light", "dark"] as const)(
    "persists and selects the %s theme inline",
    async (preference) => {
      const view = await render(<AppearanceSettingsScreen />)
      await fireEvent.press(
        view.getByTestId(`settings-theme-choice-${preference}`),
      )
      expect(getString(SETTINGS_KEYS.theme)).toBe(preference)
      expect(
        view.getByTestId(`settings-theme-choice-${preference}`).props
          .accessibilityState.selected,
      ).toBe(true)
    },
  )

  // Regression (G7-#2): a migrated "calendar" startup screen had no control.
  it("defaults the startup screen to Home and switches it inline", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    const choice = (tab: string) =>
      view.getByTestId(`settings-startup-tab-choice-${tab}`)
    expect(choice("home").props.accessibilityState.selected).toBe(true)
    await fireEvent.press(choice("calendar"))
    expect(getString(SETTINGS_KEYS.startupTab)).toBe("calendar")
    expect(choice("calendar").props.accessibilityState.selected).toBe(true)
    await fireEvent.press(choice("home"))
    expect(getString(SETTINGS_KEYS.startupTab)).toBe("home")
  })

  it("ticks a selection haptic on a theme change only", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    await fireEvent.press(view.getByTestId("settings-theme-choice-system"))
    expect(haptics.selection).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId("settings-theme-choice-dark"))
    expect(haptics.selection).toHaveBeenCalledTimes(1)
  })

  it("names the language row once, never as a section title too", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    expect(view.getAllByText("Language")).toHaveLength(1)
  })

  it("pushes the Router-owned language page", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    await fireEvent.press(view.getByTestId("settings-language-row"))
    expect(mockPush).toHaveBeenCalledWith("/language-settings")
  })
})

describe("AppearanceSettingsScreen on Android", () => {
  usePlatform("android")

  it("labels each preference once, without duplicate section titles", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    expect(view.getAllByText("Theme")).toHaveLength(1)
    expect(view.getAllByText("Language")).toHaveLength(1)
  })

  it.each(["system", "light", "dark"] as const)(
    "commits and closes the %s theme choice",
    async (preference) => {
      const view = await render(<AppearanceSettingsScreen />)
      await fireEvent.press(view.getByTestId("settings-theme-row"))
      await fireEvent.press(
        view.getByTestId(`settings-theme-dialog-${preference}`),
      )
      expect(getString(SETTINGS_KEYS.theme)).toBe(preference)
      expect(view.queryByTestId("settings-theme-dialog")).toBeNull()
    },
  )

  it("shows a migrated Calendar startup screen and switches it back Home", async () => {
    setString(SETTINGS_KEYS.startupTab, "calendar")
    const view = await render(<AppearanceSettingsScreen />)
    expect(view.getByText("Calendar")).toBeTruthy()
    await fireEvent.press(view.getByTestId("settings-startup-tab-row"))
    await fireEvent.press(view.getByTestId("settings-startup-tab-dialog-home"))
    expect(getString(SETTINGS_KEYS.startupTab)).toBe("home")
    expect(view.queryByTestId("settings-startup-tab-dialog")).toBeNull()
  })

  it("does not persist on Cancel, outside tap, or Back dismissal", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    await fireEvent.press(view.getByTestId("settings-theme-row"))
    await fireEvent.press(view.getByTestId("settings-theme-dialog-cancel"))
    expect(getString(SETTINGS_KEYS.theme)).toBeUndefined()

    await fireEvent.press(view.getByTestId("settings-theme-row"))
    await act(() =>
      view.getByTestId("settings-theme-dialog").props.onDismissRequest(),
    )
    expect(getString(SETTINGS_KEYS.theme)).toBeUndefined()
  })

  it("does not persist language on Cancel, outside tap, or Back dismissal", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    await fireEvent.press(view.getByTestId("settings-language-row"))
    await fireEvent.press(view.getByTestId("settings-language-dialog-cancel"))
    expect(getString(SETTINGS_KEYS.language)).toBeUndefined()

    await fireEvent.press(view.getByTestId("settings-language-row"))
    await act(() =>
      view.getByTestId("settings-language-dialog").props.onDismissRequest(),
    )
    expect(getString(SETTINGS_KEYS.language)).toBeUndefined()
  })

  it("translates the mounted page after a language selection", async () => {
    const view = await render(<AppearanceSettingsScreen />)
    await fireEvent.press(view.getByTestId("settings-language-row"))
    await fireEvent.press(view.getByTestId("settings-language-dialog-fr"))
    expect(getString(SETTINGS_KEYS.language)).toBe("fr")
    expect(i18n.resolvedLanguage).toBe("fr")
    expect(view.getAllByText("Thème").length).toBeGreaterThan(0)
  })
})
