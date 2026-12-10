import { act, fireEvent, render, within } from "@testing-library/react-native"
import { router } from "expo-router"
import {
  AccessibilityInfo,
  AppState,
  type AppStateStatus,
  BackHandler,
  Platform,
  StyleSheet,
} from "react-native"

import { haptics } from "@/design"
import { clearTimezoneRuntimeSupportCache } from "@/features/settings/data"
import { SETTINGS_KEYS } from "@/features/settings/prefs"
import { useColorScheme } from "@/hooks/use-color-scheme"
import i18n from "@/i18n"
import { getString, remove, setString } from "@/storage"
import { Colors } from "@/theme"

import TimezoneChooserScreen from "./timezone-chooser-screen"

jest.mock("expo-router", () => {
  const React = jest.requireActual("react")
  const { Pressable, Text, TextInput, View } =
    jest.requireActual("react-native")
  const Toolbar = ({
    children,
    placement,
  }: {
    children?: unknown
    placement?: string
  }) =>
    React.createElement(
      View,
      { testID: `chooser-toolbar-${placement}`, placement },
      children,
    )
  function ToolbarButton({
    children,
    onPress,
  }: {
    children?: unknown
    onPress?: () => void
  }) {
    return React.createElement(
      Pressable,
      { testID: "chooser-close", onPress },
      React.createElement(Text, null, children),
    )
  }
  function ToolbarSearchBarSlot() {
    return React.createElement(View, { testID: "toolbar-search-slot" })
  }
  Toolbar.Button = ToolbarButton
  Toolbar.SearchBarSlot = ToolbarSearchBarSlot
  const SearchBar = (props: {
    allowToolbarIntegration?: boolean
    onCancelButtonPress?: () => void
    onChangeText?: (event: { nativeEvent: { text: string } }) => void
    onClose?: () => void
    placeholder?: string
  }) =>
    React.createElement(TextInput, {
      ...props,
      testID: "timezone-search",
      placeholder: props.placeholder,
      onChangeText: (text: string) =>
        props.onChangeText?.({ nativeEvent: { text } }),
    })
  return {
    router: { back: jest.fn() },
    useNavigation: () => mockNavigation,
    Stack: {
      Screen: ({ options }: { options?: object }) => {
        const { HeaderActionsPreview } = jest.requireActual(
          "@/test-support/header-actions-preview",
        )
        return React.createElement(HeaderActionsPreview, { options })
      },
      SearchBar,
      Toolbar,
    },
  }
})

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}))
const mockInsets = { top: 0, right: 0, bottom: 34, left: 0 }

jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: jest.fn() }))

const mockColorScheme = jest.mocked(useColorScheme)
const platformWithPad = Platform as typeof Platform & {
  isPad: boolean
  Version: typeof Platform.Version
}
const originalPlatform = {
  OS: Platform.OS,
  Version: Platform.Version,
  isPad: platformWithPad.isPad,
}
let focusListener: (() => void) | undefined
const mockUnsubscribe = jest.fn()
const mockNavigation = {
  addListener: jest.fn((_event: string, listener: () => void) => {
    focusListener = listener
    return mockUnsubscribe
  }),
}

beforeEach(() => {
  mockColorScheme.mockReturnValue("light")
  mockNavigation.addListener.mockClear()
})

afterEach(async () => {
  remove(SETTINGS_KEYS.timezone)
  remove(SETTINGS_KEYS.lastManualTimezone)
  clearTimezoneRuntimeSupportCache()
  jest.mocked(router.back).mockClear()
  Platform.OS = originalPlatform.OS
  platformWithPad.Version = originalPlatform.Version
  platformWithPad.isPad = originalPlatform.isPad
  await i18n.changeLanguage("en")
  jest.restoreAllMocks()
})

describe("TimezoneChooserScreen", () => {
  // Regression (P0): an inline useFocusEffect callback changed identity on
  // every render, so it re-ran, setNow re-rendered, and the screen looped
  // forever. The focus refresh now subscribes once and settles.
  it("subscribes to focus once across renders", async () => {
    const view = await render(<TimezoneChooserScreen />)
    await view.rerender(<TimezoneChooserScreen />)
    await act(() => focusListener?.())

    expect(mockNavigation.addListener).toHaveBeenCalledTimes(1)
    expect(mockNavigation.addListener).toHaveBeenCalledWith(
      "focus",
      expect.any(Function),
    )
  })

  it("refreshes current offsets when the app returns to the foreground", async () => {
    let listener: ((state: AppStateStatus) => void) | undefined
    const subscription = { remove: jest.fn() }
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, next) => {
        listener = next
        return subscription
      })
    jest.useFakeTimers().setSystemTime(new Date("2026-01-15T12:00:00Z"))
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("Europe Paris"),
    )
    expect(
      within(view.getByTestId("timezone-result-Europe/Paris")).getByText(
        "UTC+01:00",
      ),
    ).toBeTruthy()
    jest.setSystemTime(new Date("2026-07-15T12:00:00Z"))
    await act(() => listener?.("active"))
    expect(
      within(view.getByTestId("timezone-result-Europe/Paris")).getByText(
        "UTC+02:00",
      ),
    ).toBeTruthy()
    view.unmount()
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it("owns one inset-aware lazy list and filters common cities", async () => {
    const view = await render(<TimezoneChooserScreen />)
    expect(view.getAllByTestId("timezone-results-list")).toHaveLength(1)
    expect(
      view.getByTestId("timezone-results-list").props
        .contentInsetAdjustmentBehavior,
    ).toBe("automatic")
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("Lyon"),
    )
    expect(view.getByTestId("timezone-result-Europe/Paris")).toBeTruthy()
  })

  it("pins the validated remembered manual zone while automatic mode is active", async () => {
    setString(SETTINGS_KEYS.timezone, "system")
    setString(SETTINGS_KEYS.lastManualTimezone, "Asia/Kathmandu")

    const view = await render(<TimezoneChooserScreen />)

    expect(view.getByTestId("timezone-section-current")).toHaveTextContent(
      "Recent",
    )
    expect(view.getAllByTestId(/^timezone-result-/)[0]?.props.testID).toBe(
      "timezone-result-Asia/Kathmandu",
    )
    expect(
      view.getByTestId("timezone-result-Asia/Kathmandu").props
        .accessibilityState.selected,
    ).toBe(false)
  })

  it("marks the active zone with a check and the selected state", async () => {
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("Europe Paris"),
    )

    const row = view.getByTestId("timezone-result-Europe/Paris")
    expect(row.props.accessibilityLabel).toMatch(/^Paris, /)
    expect(row.props.accessibilityLabel).not.toContain("UTC")
    expect(row.props.accessibilityValue.text).toMatch(/^UTC\+0[12]:00$/)
    expect(row.props.accessibilityState.selected).toBe(true)
    expect(
      view.getByTestId("timezone-result-Europe/Paris-check", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    expect(view.queryByText("Selected")).toBeNull()
  })

  it("groups the active zone under Current above All Time Zones until a search", async () => {
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)

    expect(view.getByTestId("timezone-section-current")).toHaveTextContent(
      "Current",
    )
    expect(view.getByTestId("timezone-section-all")).toHaveTextContent(
      "All Time Zones",
    )
    expect(view.getAllByTestId(/^timezone-result-/)[0]?.props.testID).toBe(
      "timezone-result-Europe/Paris",
    )
    expect(view.getAllByTestId("timezone-result-Europe/Paris")).toHaveLength(1)

    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("Paris"),
    )
    expect(view.queryByTestId("timezone-section-current")).toBeNull()
    expect(view.queryByTestId("timezone-section-all")).toBeNull()
  })

  it("lists every zone in one untitled section without a manual zone", async () => {
    const view = await render(<TimezoneChooserScreen />)
    expect(view.queryByTestId("timezone-section-current")).toBeNull()
    expect(view.queryByTestId("timezone-section-all")).toBeNull()
  })

  it("selects the exact identifier, writes both keys, and navigates once", async () => {
    const selection = jest
      .spyOn(haptics, "selection")
      .mockImplementation(() => undefined)
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("Kathmandu"),
    )
    await fireEvent.press(view.getByTestId("timezone-result-Asia/Kathmandu"))
    await fireEvent.press(view.getByTestId("timezone-result-Asia/Kathmandu"))
    expect(getString(SETTINGS_KEYS.timezone)).toBe("Asia/Kathmandu")
    expect(getString(SETTINGS_KEYS.lastManualTimezone)).toBe("Asia/Kathmandu")
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(selection).toHaveBeenCalledTimes(1)
  })

  it("clear and list gestures do not navigate or mutate", async () => {
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("zzzz-no-zone"),
    )
    expect(view.getByTestId("timezone-no-results")).toBeTruthy()
    await act(() => view.getByTestId("timezone-search").props.onChangeText(""))
    fireEvent(view.getByTestId("timezone-results-list"), "scrollBeginDrag")
    expect(getString(SETTINGS_KEYS.timezone)).toBe("Europe/Paris")
    expect(router.back).not.toHaveBeenCalled()
  })

  it("announces no results once while the query keeps changing", async () => {
    Platform.OS = "ios"
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
      .mockImplementation(() => undefined)
    announce.mockClear()
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("zzzz-no-zone"),
    )
    const title = view.getByRole("header")
    expect(
      within(view.getByTestId("timezone-no-results")).getByRole("header"),
    ).toBe(title)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("zzzz-no-zones"),
    )
    expect(announce).toHaveBeenCalledTimes(1)
    announce.mockRestore()
  })

  it("rejects activation when a catalog result is unavailable at runtime", async () => {
    const DateTimeFormat = Intl.DateTimeFormat
    jest.spyOn(Intl, "DateTimeFormat").mockImplementation((locale, options) => {
      if (options?.timeZone === "US/Eastern")
        throw new RangeError("unsupported")
      return new DateTimeFormat(locale, options)
    })
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("US Eastern"),
    )

    const unavailable = view.getByTestId("timezone-result-US/Eastern")
    expect(unavailable.props.accessibilityState.disabled).toBe(true)
    await fireEvent.press(unavailable)
    expect(getString(SETTINGS_KEYS.timezone)).toBe("Europe/Paris")
    expect(router.back).not.toHaveBeenCalled()
  })

  it("uses the iOS 26 bottom toolbar and clears transient search natively", async () => {
    Platform.OS = "ios"
    jest.spyOn(Platform, "Version", "get").mockReturnValue("26.0")
    jest.spyOn(platformWithPad, "isPad", "get").mockReturnValue(false)
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)

    expect(view.getByTestId("chooser-toolbar-bottom")).toBeTruthy()
    expect(view.getByTestId("toolbar-search-slot")).toBeTruthy()
    expect(view.queryByTestId("timezone-close")).toBeNull()
    await fireEvent.press(view.getByTestId("chooser-close"))
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(
      view.getByTestId("timezone-search").props.allowToolbarIntegration,
    ).toBe(true)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("no result"),
    )
    expect(view.getByTestId("timezone-no-results")).toBeTruthy()
    await act(() =>
      view.getByTestId("timezone-search").props.onCancelButtonPress(),
    )
    expect(view.queryByTestId("timezone-no-results")).toBeNull()
  })

  it("closes once on iOS and leaves preferences intact on sheet unmount", async () => {
    Platform.OS = "ios"
    platformWithPad.Version = "18.0"
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)

    expect(view.queryByTestId("chooser-toolbar-bottom")).toBeNull()
    await fireEvent.press(view.getByRole("button", { name: "Close" }))
    expect(router.back).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(getString(SETTINGS_KEYS.timezone)).toBe("Europe/Paris")
  })

  it("puts the M3 close icon in the Android bar", async () => {
    Platform.OS = "android"
    const view = await render(<TimezoneChooserScreen />)
    await fireEvent.press(view.getByTestId("timezone-close"))
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(
      StyleSheet.flatten(
        view.getByTestId("timezone-results-list").props.contentContainerStyle,
      ),
    ).toMatchObject({ paddingBottom: 34 })
  })

  it("delegates Android back to the native Stack and preserves state on unmount", async () => {
    Platform.OS = "android"
    const backListener = jest.spyOn(BackHandler, "addEventListener")
    setString(SETTINGS_KEYS.timezone, "Europe/Paris")
    const view = await render(<TimezoneChooserScreen />)

    expect(view.queryByTestId("chooser-close")).toBeNull()
    expect(backListener).not.toHaveBeenCalled()
    view.unmount()
    expect(getString(SETTINGS_KEYS.timezone)).toBe("Europe/Paris")
    expect(router.back).not.toHaveBeenCalled()
  })

  it("refreshes offsets when the native route regains focus", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-01-15T12:00:00Z"))
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("Europe Paris"),
    )
    expect(
      within(view.getByTestId("timezone-result-Europe/Paris")).getByText(
        "UTC+01:00",
      ),
    ).toBeTruthy()

    jest.setSystemTime(new Date("2026-07-15T12:00:00Z"))
    await act(() => focusListener?.())
    expect(
      within(view.getByTestId("timezone-result-Europe/Paris")).getByText(
        "UTC+02:00",
      ),
    ).toBeTruthy()
    jest.useRealTimers()
  })

  it("renders French labels in the current theme", async () => {
    await i18n.changeLanguage("fr")
    mockColorScheme.mockReturnValue("dark")
    const view = await render(<TimezoneChooserScreen />)
    await act(() =>
      view.getByTestId("timezone-search").props.onChangeText("Londres"),
    )

    const london = view.getByTestId("timezone-result-Europe/London")
    expect(
      StyleSheet.flatten(within(london).getByText("Londres").props.style).color,
    ).toBe(Colors.dark.text)
  })
})
