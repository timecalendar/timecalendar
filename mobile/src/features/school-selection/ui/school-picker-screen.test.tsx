import { act, fireEvent, render } from "@testing-library/react-native"
import {
  type NativeStackNavigationOptions,
  router,
  Stack,
  useLocalSearchParams,
} from "expo-router"
import {
  AccessibilityInfo,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native"

import { useSchools } from "@/features/school-selection/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { headerBarItem } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { Colors, Spacing } from "@/theme"

import SchoolPickerScreen from "./school-picker-screen"

// Presentational (70% floor): renders rows from a mocked useSchools through the
// real theme + i18n trees; loading/error/empty/no-results states render; the
// retry triggers refetch; selecting a school navigates to the group step with
// the id (mocked router.push). The native header chrome (title + search bar)
// is asserted through the options handed to the mocked Stack.Screen — the
// search filter is driven by invoking headerSearchBarOptions.onChangeText, the
// same seam the native UISearchController/SearchView drives at runtime. The
// data sub-barrel mocks only its hook — the REAL schoolMatches helper is kept
// (requireActual) so the screen filters through it, proving the accent/code
// search wiring (the helper's own edge cases live in search.test.ts).
jest.mock("@/features/school-selection/data", () => ({
  ...jest.requireActual("@/features/school-selection/data"),
  useSchools: jest.fn(),
}))

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}))

// The row writes the import draft before navigating; mock the onboarding seam so
// the picker test stays about the picker (the draft's own behaviour is proven in
// onboarding/draft).
const mockSetListedInstitution = jest.fn()
const mockSetCalendarName = jest.fn()
jest.mock("@/features/onboarding", () => ({
  ...jest.requireActual("@/features/onboarding"),
  useImportDraft: () => ({
    setListedInstitution: mockSetListedInstitution,
    setCalendarName: mockSetCalendarName,
  }),
}))
jest.mock("@/features/export-guides/ui", () => ({
  emitExportGuideEvent: jest.fn(),
}))

jest.mock("expo-router", () => ({
  router: { dismiss: jest.fn(), push: jest.fn() },
  Stack: { Screen: jest.fn(() => null) },
  useLocalSearchParams: jest.fn(() => ({})),
}))

let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 }
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native")
  return {
    SafeAreaInsetsContext: jest.requireActual("react-native-safe-area-context")
      .SafeAreaInsetsContext,
    SafeAreaView: ({
      children,
      edges,
      style,
      ...props
    }: React.ComponentProps<typeof View> & { edges?: string[] }) => (
      <View
        {...props}
        style={[
          style,
          edges?.includes("bottom") && { paddingBottom: mockInsets.bottom },
        ]}
      >
        {children}
      </View>
    ),
  }
})

const mockUseSchools = useSchools as jest.Mock
const mockPush = router.push as jest.Mock
const mockDismiss = router.dismiss as jest.Mock
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockStackScreen = Stack.Screen as unknown as jest.Mock
const mockUseColorScheme = useColorScheme as jest.Mock
const hidden = { includeHiddenElements: true }

const screenOptions = () =>
  mockStackScreen.mock.lastCall?.[0].options as {
    title: string
    headerTitle: string
    headerLeft?: () => React.ReactElement
    unstable_headerLeftItems?: NativeStackNavigationOptions["unstable_headerLeftItems"]
    headerSearchBarOptions: {
      placeholder: string
      textColor: string
      hintTextColor: string
      headerIconColor: string
      onChangeText: (e: { nativeEvent: { text: string } }) => void
      onCancelButtonPress: () => void
      onClose: () => void
    }
  }

const typeSearch = async (text: string) => {
  await act(async () => {
    screenOptions().headerSearchBarOptions.onChangeText({
      nativeEvent: { text },
    })
  })
}

const ready = (
  schools: {
    id: string
    name: string
    code?: string
    imageUrl: string
    imageUrlDark?: string | null
  }[],
  refetch = jest.fn(),
) => ({
  schools: schools.map((s) => ({ code: "", imageUrlDark: null, ...s })),
  isLoading: false,
  isError: false,
  refetch,
})

beforeEach(() => {
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 }
  mockUseColorScheme.mockReturnValue("light")
  mockPush.mockClear()
  mockDismiss.mockClear()
  mockUseLocalSearchParams.mockReturnValue({})
  mockStackScreen.mockClear()
})

describe("SchoolPickerScreen", () => {
  it("lays the list edge to edge, even on a tablet", async () => {
    mockUseSchools.mockReturnValue(ready([]))
    const { getByTestId } = await render(<SchoolPickerScreen />)
    const owner = getByTestId("onboarding-school-content")

    await act(() =>
      fireEvent(owner, "layout", {
        nativeEvent: { layout: { width: 1024, height: 0, x: 0, y: 0 } },
      }),
    )

    const list = owner.children[0] as unknown as {
      props: { contentContainerStyle: unknown }
    }
    const style = StyleSheet.flatten(
      list.props.contentContainerStyle as StyleProp<ViewStyle>,
    )
    expect(style?.maxWidth).toBeUndefined()
    expect(style?.paddingHorizontal ?? 0).toBe(0)
    expect(StyleSheet.flatten(owner.props.style).paddingTop ?? 0).toBe(0)
  })

  describe("on Android", () => {
    usePlatform("android")

    it("keeps the bottom inset on the page instead of duplicating it in the list", async () => {
      mockInsets = { top: 0, right: 0, bottom: 24, left: 0 }
      mockUseSchools.mockReturnValue(
        ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
      )
      const { getByTestId } = await render(<SchoolPickerScreen />)
      const owner = getByTestId("onboarding-school-content")
      const list = owner.children[0] as unknown as {
        props: { contentContainerStyle: StyleProp<ViewStyle> }
      }

      expect(StyleSheet.flatten(owner.props.style)).toMatchObject({
        paddingBottom: 24,
      })
      expect(
        StyleSheet.flatten(list.props.contentContainerStyle),
      ).toMatchObject({
        paddingBottom: Spacing.three,
      })
    })

    it("leaves calendar management's back to the native header", async () => {
      mockUseLocalSearchParams.mockReturnValue({
        source: "calendar-management",
      })
      mockUseSchools.mockReturnValue(ready([]))
      await render(<SchoolPickerScreen />)

      expect(screenOptions().headerLeft).toBeUndefined()
      expect(screenOptions().unstable_headerLeftItems).toBeUndefined()
    })
  })

  it("puts the localized title and search field in the native header", async () => {
    mockUseSchools.mockReturnValue(ready([]))
    const { queryByRole } = await render(<SchoolPickerScreen />)

    expect(screenOptions().title).toBe("Choose a school")
    expect(screenOptions().headerTitle).toBeUndefined()
    expect(queryByRole("header", { name: "Choose a school" })).toBeNull()
    expect(screenOptions().headerSearchBarOptions.placeholder).toBe(
      "Search schools",
    )
  })

  it.each(["light", "dark"] as const)(
    "colors the header search field text for the %s scheme",
    async (scheme) => {
      mockUseColorScheme.mockReturnValue(scheme)
      mockUseSchools.mockReturnValue(ready([]))
      await render(<SchoolPickerScreen />)

      expect(screenOptions().headerSearchBarOptions).toMatchObject({
        textColor: Colors[scheme].text,
        hintTextColor: Colors[scheme].textSecondary,
        headerIconColor: Colors[scheme].text,
      })
    },
  )

  it("returns to calendar management from its scoped add-school flow", async () => {
    mockUseLocalSearchParams.mockReturnValue({ source: "calendar-management" })
    mockUseSchools.mockReturnValue(ready([]))
    await render(<SchoolPickerScreen />)

    const back = headerBarItem(
      screenOptions(),
      "left",
      "onboarding-school-back",
    )
    expect(back).toMatchObject({
      accessibilityLabel: "Back",
      icon: { type: "sfSymbol", name: "chevron.backward" },
    })
    back?.onPress()
    expect(mockDismiss).toHaveBeenCalledTimes(1)
  })

  it("renders a row per school with the subtitle context line", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "univeiffel", name: "Université Gustave Eiffel", imageUrl: "" },
      ]),
    )
    const { getByText, getByTestId, queryByText } = await render(
      <SchoolPickerScreen />,
    )

    expect(queryByText("Choose a school")).toBeNull()
    expect(getByText("Université Gustave Eiffel")).toBeTruthy()
    expect(getByText("Your timetable comes from your school.")).toBeTruthy()
    const row = getByTestId("onboarding-school-row-univeiffel")
    // The label is the bare school name (matchable cross-platform); the select
    // affordance is the hint.
    expect(row.props.accessibilityLabel).toBe("Université Gustave Eiffel")
    expect(row.props.accessibilityHint).toBe(
      "Starts importing this school's timetable",
    )
  })

  it("offers the manual calendar path before searching", async () => {
    mockUseSchools.mockReturnValue(
      ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
    )
    const { getAllByRole, getByTestId, getByText } = await render(
      <SchoolPickerScreen />,
    )

    expect(getByText("I can't find my school")).toBeTruthy()
    expect(
      getAllByRole("button").map((button) => button.props.accessibilityLabel),
    ).toEqual(["Alpha University", "I can't find my school"])
    const action = getByTestId("onboarding-school-missing")
    expect(action.props.accessibilityHint).toBe(
      "Enter your institution's name and import your timetable",
    )
    fireEvent.press(action)
    expect(mockPush).toHaveBeenCalledWith("/onboarding/institution-name")
  })

  it("shows the loading state", async () => {
    mockUseSchools.mockReturnValue({
      schools: [],
      isLoading: true,
      isError: false,
      refetch: jest.fn(),
    })
    const { getByRole } = await render(<SchoolPickerScreen />)
    const progress = getByRole("progressbar", { name: "Loading schools…" })
    expect(progress.props.accessibilityState).toEqual({ busy: true })
  })

  it("shows the empty state when there are no schools", async () => {
    mockUseSchools.mockReturnValue(ready([]))
    const { getByRole, getByText } = await render(<SchoolPickerScreen />)
    expect(getByRole("header", { name: "No schools available." })).toBeTruthy()
    expect(getByText("I can't find my school")).toBeTruthy()
  })

  it("shows the error state with an accessible retry that refetches", async () => {
    const refetch = jest.fn()
    mockUseSchools.mockReturnValue({
      schools: [],
      isLoading: false,
      isError: true,
      refetch,
    })
    const { getByText, getByTestId } = await render(<SchoolPickerScreen />)

    expect(getByText("Could not load schools.")).toBeTruthy()
    expect(
      StyleSheet.flatten(getByTestId("onboarding-school-error").props.style),
    ).toMatchObject({
      paddingHorizontal: Spacing.four,
      paddingVertical: Spacing.five,
    })
    fireEvent.press(getByTestId("onboarding-school-retry"))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("keeps cached schools and one recovery notice after a refresh failure", async () => {
    const refetch = jest.fn()
    mockUseSchools.mockReturnValue({
      ...ready(
        [{ id: "cached", name: "Cached University", imageUrl: "" }],
        refetch,
      ),
      isError: true,
    })
    const { getByText, getByTestId, queryByTestId, getAllByTestId } =
      await render(<SchoolPickerScreen />)
    expect(getByText("Cached University")).toBeTruthy()
    expect(getByText("Could not load schools.")).toBeTruthy()
    expect(getByTestId("onboarding-school-cached-error")).toBeTruthy()
    expect(queryByTestId("onboarding-school-error")).toBeNull()
    expect(getAllByTestId("onboarding-school-retry")).toHaveLength(1)
    await fireEvent.press(getByTestId("onboarding-school-retry"))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("keeps search-empty guidance alongside a cached refresh failure", async () => {
    mockUseSchools.mockReturnValue({
      ...ready([{ id: "cached", name: "Cached University", imageUrl: "" }]),
      isError: true,
    })
    const view = await render(<SchoolPickerScreen />)
    await typeSearch("No match")
    expect(view.getByTestId("onboarding-school-cached-error")).toBeTruthy()
    expect(view.queryByTestId("onboarding-school-error")).toBeNull()
    expect(view.getByText("I can't find my school")).toBeTruthy()
    expect(view.getAllByTestId("onboarding-school-retry")).toHaveLength(1)
  })

  // The group step is off the normal path (TIM-391 / design D10): it persisted a
  // selection and dismissed WITHOUT creating a calendar. The row now seeds the
  // import draft and opens the programme step.
  it("seeds the listed draft and opens the programme step on select", async () => {
    const school = {
      id: "univeiffel",
      name: "Eiffel",
      imageUrl: "",
      intranetUrl: null,
      exportGuide: {
        providerSlug: "generic",
        requireProgramme: true,
        requireConnect: false,
        catalogueVersion: "test-v1",
      },
    }
    mockUseSchools.mockReturnValue(ready([school]))
    const { getByTestId } = await render(<SchoolPickerScreen />)

    fireEvent.press(getByTestId("onboarding-school-row-univeiffel"))
    expect(mockSetListedInstitution).toHaveBeenCalledWith(
      expect.objectContaining({ id: "univeiffel" }),
    )
    expect(mockPush).toHaveBeenCalledWith("/onboarding/programme")
  })

  it("filters the list from the header search bar", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "a", name: "Alpha University", imageUrl: "" },
        { id: "b", name: "Beta College", imageUrl: "" },
      ]),
    )
    const { queryByText } = await render(<SchoolPickerScreen />)

    await typeSearch("beta")
    expect(queryByText("Alpha University")).toBeNull()
    expect(queryByText("Beta College")).toBeTruthy()
  })

  it("keeps the manual path under partial search results (G3-M16)", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "a", name: "Alpha University", imageUrl: "" },
        { id: "b", name: "Beta College", imageUrl: "" },
      ]),
    )
    const { getAllByTestId, getByTestId, queryByText } = await render(
      <SchoolPickerScreen />,
    )

    await typeSearch("beta")
    expect(queryByText("Beta College")).toBeTruthy()
    expect(getAllByTestId("onboarding-school-missing")).toHaveLength(1)
    expect(queryByText("Your timetable comes from your school.")).toBeNull()
    fireEvent.press(getByTestId("onboarding-school-missing"))
    expect(mockPush).toHaveBeenCalledWith("/onboarding/institution-name")
  })

  it("filters accent-insensitively through the search helper", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "e", name: "Université Gustave Eiffel", imageUrl: "" },
        { id: "b", name: "Beta College", imageUrl: "" },
      ]),
    )
    const { queryByText } = await render(<SchoolPickerScreen />)

    await typeSearch("eiffel")
    expect(queryByText("Université Gustave Eiffel")).toBeTruthy()
    expect(queryByText("Beta College")).toBeNull()
  })

  it("filters by a code-only needle through the search helper", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        {
          id: "e",
          name: "Université Gustave Eiffel",
          code: "UPEM",
          imageUrl: "",
        },
        { id: "b", name: "Beta College", code: "BC", imageUrl: "" },
      ]),
    )
    const { queryByText } = await render(<SchoolPickerScreen />)

    await typeSearch("upem")
    expect(queryByText("Université Gustave Eiffel")).toBeTruthy()
    expect(queryByText("Beta College")).toBeNull()
  })

  it("shows the no-results state naming the query, hiding the subtitle", async () => {
    mockUseSchools.mockReturnValue(
      ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
    )
    const { queryByText, getByText } = await render(<SchoolPickerScreen />)

    await typeSearch("zzz")
    expect(queryByText("Alpha University")).toBeNull()
    expect(getByText("No results for “zzz”")).toBeTruthy()
    expect(getByText("I can't find my school")).toBeTruthy()
    expect(queryByText("Your timetable comes from your school.")).toBeNull()
    fireEvent.press(getByText("I can't find my school"))
    expect(mockPush).toHaveBeenCalledWith("/onboarding/institution-name")
  })

  it("restores the full list when the iOS search is cancelled", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "a", name: "Alpha University", imageUrl: "" },
        { id: "b", name: "Beta College", imageUrl: "" },
      ]),
    )
    const { queryByText } = await render(<SchoolPickerScreen />)

    await typeSearch("beta")
    expect(queryByText("Alpha University")).toBeNull()
    await act(async () => {
      screenOptions().headerSearchBarOptions.onCancelButtonPress()
    })
    expect(queryByText("Alpha University")).toBeTruthy()
  })

  it("restores the full list when the Android search view closes", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "a", name: "Alpha University", imageUrl: "" },
        { id: "b", name: "Beta College", imageUrl: "" },
      ]),
    )
    const { queryByText } = await render(<SchoolPickerScreen />)

    await typeSearch("beta")
    expect(queryByText("Alpha University")).toBeNull()
    await act(async () => {
      screenOptions().headerSearchBarOptions.onClose()
    })
    expect(queryByText("Alpha University")).toBeTruthy()
  })

  it("renders the logo image when the school has one", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "a", name: "Alpha", imageUrl: "https://cdn.example/a.png" },
      ]),
    )
    const { getByTestId, queryByTestId } = await render(<SchoolPickerScreen />)

    expect(getByTestId("onboarding-school-logo-a", hidden)).toBeTruthy()
    expect(
      queryByTestId("onboarding-school-logo-a-monogram", hidden),
    ).toBeNull()
  })

  it("renders the dark logo in dark mode", async () => {
    mockUseColorScheme.mockReturnValue("dark")
    mockUseSchools.mockReturnValue(
      ready([
        {
          id: "a",
          name: "Alpha",
          imageUrl: "https://cdn.example/a.png",
          imageUrlDark: "https://cdn.example/a-dark.png",
        },
      ]),
    )
    const { getByTestId } = await render(<SchoolPickerScreen />)

    expect(
      getByTestId("onboarding-school-logo-a", hidden).props.source,
    ).toEqual([{ uri: "https://cdn.example/a-dark.png" }])
  })

  it("uses the light logo in dark mode when no dark logo exists", async () => {
    mockUseColorScheme.mockReturnValue("dark")
    mockUseSchools.mockReturnValue(
      ready([
        { id: "a", name: "Alpha", imageUrl: "https://cdn.example/a.png" },
      ]),
    )
    const { getByTestId } = await render(<SchoolPickerScreen />)

    expect(
      getByTestId("onboarding-school-logo-a", hidden).props.source,
    ).toEqual([{ uri: "https://cdn.example/a.png" }])
  })

  it("falls back to the monogram when there is no logo url", async () => {
    mockUseSchools.mockReturnValue(
      ready([{ id: "b", name: "beta college", imageUrl: "" }]),
    )
    const { getByTestId, getByText } = await render(<SchoolPickerScreen />)

    expect(
      getByTestId("onboarding-school-logo-b-monogram", hidden),
    ).toBeTruthy()
    expect(getByText("B", hidden)).toBeTruthy()
  })

  it("announces the status to VoiceOver once per state kind, not per query", async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
      .mockImplementation(() => undefined)
    announce.mockClear()
    mockUseSchools.mockReturnValue(
      ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
    )
    await render(<SchoolPickerScreen />)

    await typeSearch("z")
    expect(announce).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith("No results for “z”", {
      queue: true,
    })
    await typeSearch("zz")
    expect(announce).toHaveBeenCalledTimes(1)
    announce.mockRestore()
  })

  describe.each(["ios", "android"] as const)("row separators on %s", (os) => {
    usePlatform(os)
    const count = 1

    it("separates rows with a divider inset to the text", async () => {
      mockUseSchools.mockReturnValue(
        ready([
          { id: "a", name: "Alpha University", imageUrl: "" },
          { id: "b", name: "Beta College", imageUrl: "" },
        ]),
      )
      const { queryAllByTestId } = await render(<SchoolPickerScreen />)

      const separators = queryAllByTestId("onboarding-school-separator", hidden)
      expect(separators).toHaveLength(count)
      expect(StyleSheet.flatten(separators[0]!.props.style)).toMatchObject({
        paddingStart: Spacing.three + 40 + Spacing.three,
      })
    })
  })

  describe.each(["ios", "android"] as const)("status glyph on %s", (os) => {
    usePlatform(os)

    it("hides the no-results symbol from assistive technology", async () => {
      mockUseSchools.mockReturnValue(
        ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
      )
      const view = await render(<SchoolPickerScreen />)
      await typeSearch("zzz")
      expect(
        view.getByRole("header", { name: "No results for “zzz”" }),
      ).toBeTruthy()
      expect(
        view.queryByTestId("onboarding-school-no-results-symbol"),
      ).toBeNull()
      expect(
        view.getByTestId("onboarding-school-no-results-symbol", {
          includeHiddenElements: true,
        }),
      ).toBeTruthy()
    })
  })

  it("falls back to the monogram when the logo fails to load", async () => {
    mockUseSchools.mockReturnValue(
      ready([
        { id: "a", name: "Alpha", imageUrl: "https://cdn.example/a.png" },
      ]),
    )
    const { getByTestId } = await render(<SchoolPickerScreen />)

    await act(async () => {
      fireEvent(getByTestId("onboarding-school-logo-a", hidden), "error", {
        nativeEvent: { error: "load failed" },
      })
    })
    expect(
      getByTestId("onboarding-school-logo-a-monogram", hidden),
    ).toBeTruthy()
  })
})
