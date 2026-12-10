import { act, renderHook } from "@testing-library/react-native"
import * as SystemUI from "expo-system-ui"

import { setThemePreference, SETTINGS_KEYS } from "@/features/settings/prefs"
import { remove } from "@/storage"

import { useColorScheme, useNativeColorSchemeSync } from "./use-color-scheme"

// The C1 seam resolves the stored theme override against the device scheme:
// a stored "light"/"dark" wins, "system" falls through to the device value.
// The device scheme is driven by mocking react-native's useColorScheme, held
// in the factory so this test never imports the banned binding (L1).

// Mutate the actual module's useColorScheme rather than spreading it — spreading
// react-native enumerates its lazy native getters (FlatList, DevMenu) and forces
// them to evaluate off-device, which throws under jest-expo. The export is an
// accessor whose setter does not install the assigned function, so it is
// redefined as a plain value.
jest.mock("react-native", () => {
  const RN = jest.requireActual<typeof import("react-native")>("react-native")
  Object.defineProperty(RN, "useColorScheme", {
    value: () => mockDeviceScheme(),
  })
  Object.defineProperty(RN, "Appearance", {
    value: { setColorScheme: (scheme: unknown) => mockSetColorScheme(scheme) },
  })
  return RN
})

jest.mock("expo-system-ui", () => ({
  setBackgroundColorAsync: jest.fn(() => Promise.resolve()),
}))

const mockDeviceScheme = jest.fn()
const mockSetColorScheme = jest.fn()

describe("useColorScheme (C1 override seam)", () => {
  beforeEach(() => {
    remove(SETTINGS_KEYS.theme)
    mockDeviceScheme.mockReturnValue("dark")
  })

  it("returns the device scheme when the preference is system", async () => {
    const { result } = await renderHook(() => useColorScheme())
    expect(result.current).toBe("dark")
  })

  it("returns the stored override when the preference is light or dark", async () => {
    setThemePreference("light")
    const light = await renderHook(() => useColorScheme())
    expect(light.result.current).toBe("light")
    await light.unmount()

    // Override wins over the device scheme: set the device light, the pref dark.
    setThemePreference("dark")
    mockDeviceScheme.mockReturnValue("light")
    const dark = await renderHook(() => useColorScheme())
    expect(dark.result.current).toBe("dark")
    await dark.unmount()
  })
})

// Regression (G3-M13): the override stayed JS-only, so native chrome (tab bar,
// alerts, keyboard, pickers, the Android window) kept the OS scheme.
describe("useNativeColorSchemeSync", () => {
  beforeEach(() => {
    remove(SETTINGS_KEYS.theme)
    mockSetColorScheme.mockClear()
    jest.mocked(SystemUI.setBackgroundColorAsync).mockClear()
  })

  it("overrides the native scheme and hands it back to the OS on system", async () => {
    setThemePreference("light")
    const { rerender, unmount } = await renderHook(
      (background: string) => useNativeColorSchemeSync(background),
      { initialProps: "#ffffff" },
    )
    expect(mockSetColorScheme).toHaveBeenLastCalledWith("light")
    expect(SystemUI.setBackgroundColorAsync).toHaveBeenLastCalledWith("#ffffff")

    await act(async () => setThemePreference("dark"))
    await rerender("#000000")
    expect(mockSetColorScheme).toHaveBeenLastCalledWith("dark")
    expect(SystemUI.setBackgroundColorAsync).toHaveBeenLastCalledWith("#000000")

    await act(async () => setThemePreference("system"))
    expect(mockSetColorScheme).toHaveBeenLastCalledWith("auto")
    await unmount()
  })

  it("swallows a rejected window background update", async () => {
    jest
      .mocked(SystemUI.setBackgroundColorAsync)
      .mockRejectedValueOnce(new Error("no activity"))
    const { unmount } = await renderHook(() =>
      useNativeColorSchemeSync("#ffffff"),
    )
    await act(async () => {})
    expect(SystemUI.setBackgroundColorAsync).toHaveBeenCalledTimes(1)
    await unmount()
  })
})
