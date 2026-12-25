import { act, fireEvent, render } from "@testing-library/react-native"
import {
  type NativeStackNavigationOptions,
  router,
  useLocalSearchParams,
} from "expo-router"
import {
  AccessibilityInfo,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native"

import { haptics } from "@/design"
import { useSchools } from "@/features/school-selection/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { headerBarItem } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock, typeInSearchBar } from "@/test-support/stack-toolbar"
import { PageRhythm, resolveResponsiveLayout, Spacing } from "@/theme"

import SchoolPickerScreen from "./school-picker-screen"

// Presentational (70% floor): renders rows from a mocked useSchools through the
// real theme + i18n trees; loading/error/empty/no-results states render; the
// retry triggers refetch; selecting a school navigates to the group step with
// the id (mocked router.push). The native header chrome (title + search bar)
// is asserted through the options handed to the mocked Stack.Screen — the
// search filter is driven through the mocked <Stack.SearchBar>'s onChangeText,
// the same seam the native UISearchController/SearchView drives at runtime. The
// data sub-barrel mocks only its hook — the REAL schoolMatches helper is kept
// (requireActual) so the screen filters through it, proving the accent/code
// search wiring (the helper's own edge cases live in search.test.ts).
jest.mock("@/features/school-selection/data", () => ({
  ...jest.requireActual("@/features/school-selection/data"),
  useSchools: jest.fn(),
}))

const mockOffersSignIn = jest.fn(() => false)
jest.mock("@/features/account", () => ({
  useOffersFirstLaunchSignIn: () => mockOffersSignIn(),
}))

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}))

// The row writes the import draft before navigating; mock the onboarding seam so
// the picker test stays about the picker (the draft's own behaviour is proven in
// onboarding/draft).
const mockSetListedInstitution = jest.fn()
const mockSetCalendarName = jest.fn()
const mockSetMissingSubscriptionId = jest.fn()
jest.mock("@/features/onboarding", () => ({
  ...jest.requireActual("@/features/onboarding"),
  useImportDraft: () => ({
    setListedInstitution: mockSetListedInstitution,
    setCalendarName: mockSetCalendarName,
    setMissingSubscriptionId: mockSetMissingSubscriptionId,
  }),
}))
jest.mock("expo-router", () => ({
  router: { dismiss: jest.fn(), push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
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
const mockUseColorScheme = useColorScheme as jest.Mock
const hidden = { includeHiddenElements: true }

const screenOptions = () =>
  stackToolbarMock.screenOptions as NativeStackNavigationOptions & {
    title: string
    headerLeft?: () => React.ReactElement
  }

const searchBar = () => stackToolbarMock.searchBar!

const typeSearch = async (text: string) => {
  await act(async () => {
    typeInSearchBar(text)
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
  mockOffersSignIn.mockReturnValue(false)
  mockPush.mockClear()
  mockDismiss.mockClear()
  mockSetMissingSubscriptionId.mockClear()
  mockUseLocalSearchParams.mockReturnValue({})
  stackToolbarMock.reset()
})

describe("SchoolPickerScreen", () => {
  it("caps the grouped list in the standard lane on a tablet", async () => {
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
    const layout = resolveResponsiveLayout(1024, "standard")
    expect(style).toMatchObject({
      maxWidth: layout.contentWidth + 2 * layout.gutter,
      paddingHorizontal: layout.gutter,
    })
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
        paddingBottom: Spacing.four,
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
    expect(searchBar().placeholder).toBe("Search schools")
  })

  it.each(["calendar-management", "home", "calendar"])(
    "closes the add-school flow presented from %s with a native xmark",
    async (source) => {
      mockUseLocalSearchParams.mockReturnValue({ source })
      mockUseSchools.mockReturnValue(ready([]))
      await render(<SchoolPickerScreen />)

      const close = headerBarItem(
        screenOptions(),
        "left",
        "onboarding-school-close",
      )
      expect(close).toMatchObject({
        accessibilityLabel: "Close",
        icon: { type: "sfSymbol", name: "xmark" },
      })
      close?.onPress()
      expect(mockDismiss).toHaveBeenCalledTimes(1)
    },
  )

  it("remembers the missing calendar that this import adds again", async () => {
    mockUseSchools.mockReturnValue(ready([]))
    const { rerender } = await render(<SchoolPickerScreen />)
    expect(mockSetMissingSubscriptionId).not.toHaveBeenCalled()

    mockUseLocalSearchParams.mockReturnValue({
      source: "calendar-management",
      missingSubscription: "sub-1",
    })
    await rerender(<SchoolPickerScreen />)
    expect(mockSetMissingSubscriptionId).toHaveBeenCalledWith("sub-1")
  })

  describe("for a new link of a calendar that is already here", () => {
    const guide = { requireConnect: false, requireProgramme: true, steps: [] }
    const schools = [
      { id: "s1", name: "First", imageUrl: "", exportGuide: guide },
      { id: "s2", name: "Second", imageUrl: "", exportGuide: guide },
    ]
    const openFor = (school: string | undefined) =>
      mockUseLocalSearchParams.mockReturnValue({
        source: "calendar-management",
        missingSubscription: "sub-1",
        school,
      })

    it("opens the guide of its school once, without asking for a name", async () => {
      openFor("s2")
      mockUseSchools.mockReturnValue({ ...ready([]), isLoading: true })
      const { rerender, getByTestId } = await render(<SchoolPickerScreen />)
      expect(mockPush).not.toHaveBeenCalled()

      mockUseSchools.mockReturnValue(ready(schools))
      await rerender(<SchoolPickerScreen />)
      mockUseSchools.mockReturnValue(ready(schools))
      await rerender(<SchoolPickerScreen />)
      expect(mockSetListedInstitution).toHaveBeenCalledWith(
        expect.objectContaining({ id: "s2" }),
      )
      expect(mockPush.mock.calls).toEqual([["/onboarding/export-guide/0"]])
      // Behind it, for a student who changed school.
      expect(getByTestId("onboarding-school-row-s1")).toBeTruthy()
    })

    it.each([
      ["another school", "s2", "row-s1", undefined, "/onboarding/programme"],
      ["its own school", "s2", "row-s2", "sub-1", "/onboarding/export-guide/0"],
      [
        "an unlisted school",
        "s2",
        "missing",
        undefined,
        "/onboarding/institution-name",
      ],
      [
        "a school, when it had none",
        undefined,
        "row-s1",
        "sub-1",
        "/onboarding/export-guide/0",
      ],
    ])(
      "back on the list, %s decides whether the calendar is replaced",
      async (_, school, choice, replaced, route) => {
        openFor(school)
        mockUseSchools.mockReturnValue(ready(schools))
        const { getByTestId } = await render(<SchoolPickerScreen />)
        await fireEvent.press(getByTestId(`onboarding-school-${choice}`))
        expect(mockSetMissingSubscriptionId.mock.lastCall).toEqual([replaced])
        expect(mockPush.mock.lastCall).toEqual([route])
      },
    )

    it.each([
      ["the school is not in the list any more", "s9"],
      ["the calendar has no school", undefined],
    ])("shows the list when %s", async (_, school) => {
      openFor(school)
      mockUseSchools.mockReturnValue(ready(schools))
      const { getByTestId } = await render(<SchoolPickerScreen />)
      expect(mockPush).not.toHaveBeenCalled()
      expect(getByTestId("onboarding-school-row-s1")).toBeTruthy()
    })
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

  it("offers the manual calendar path above the list before searching", async () => {
    mockUseSchools.mockReturnValue(
      ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
    )
    const { getAllByRole, getByTestId, getByText } = await render(
      <SchoolPickerScreen />,
    )

    expect(getByText("I can't find my school")).toBeTruthy()
    expect(
      getAllByRole("button").map((button) => button.props.accessibilityLabel),
    ).toEqual([
      "I can't find my school, Not listed? Add it by name and follow the export guide.",
      "Alpha University",
    ])
    const action = getByTestId("onboarding-school-missing")
    expect(action.props.accessibilityHint).toBe(
      "Enter your institution's name and import your timetable",
    )
    fireEvent.press(action)
    expect(mockPush).toHaveBeenCalledWith("/onboarding/institution-name")
  })

  it("offers a student who has an account to sign in, under the missing school", async () => {
    mockOffersSignIn.mockReturnValue(true)
    mockUseSchools.mockReturnValue(
      ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
    )
    const view = await render(<SchoolPickerScreen />)
    expect(
      view
        .getAllByRole("button")
        .map((button) => button.props.accessibilityLabel),
    ).toEqual([
      expect.stringContaining("I can't find my school"),
      "I already have a TimeCalendar account",
      "Alpha University",
    ])
    await fireEvent.press(view.getByTestId("onboarding-school-account"))
    expect(mockPush).toHaveBeenCalledWith("/account")
  })

  it.each([
    ["the server or the installation says no", false, {}],
    ["opened from Home", true, { source: "home" }],
    ["opened to add a calendar", true, { source: "calendar-management" }],
  ])("has no line about an account when %s", async (_name, offers, params) => {
    mockOffersSignIn.mockReturnValue(offers)
    mockUseLocalSearchParams.mockReturnValue(params)
    mockUseSchools.mockReturnValue(
      ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
    )
    const view = await render(<SchoolPickerScreen />)
    expect(view.getByTestId("onboarding-school-missing")).toBeOnTheScreen()
    expect(view.queryByTestId("onboarding-school-account")).toBeNull()
    expect(view.queryByText(/account/i)).toBeNull()
  })

  describe.each(["ios", "android"] as const)("rhythm on %s", (os) => {
    usePlatform(os)
    const headerGap =
      os === "ios"
        ? PageRhythm.sectionHeaderGap.ios
        : PageRhythm.sectionHeaderGap.default

    it("sets the All schools title clear of the manual card and tight to its list", async () => {
      mockUseSchools.mockReturnValue(
        ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
      )
      const { getByTestId } = await render(<SchoolPickerScreen />)
      const title = StyleSheet.flatten(
        getByTestId("onboarding-school-list-header").props.style,
      )
      // The title names the schools below it: a full section gap separates it
      // from the "I can't find my school" card above, and only the header gap
      // separates it from its own list (it used to sit flush on the card).
      expect(title.paddingTop).toBe(PageRhythm.sectionGap)
      expect(title.paddingBottom).toBe(headerGap)
      expect(title.paddingTop).toBeGreaterThan(title.paddingBottom as number)
    })

    it("pads the list below the large title and the cached-error notice", async () => {
      mockUseSchools.mockReturnValue({
        ...ready([{ id: "a", name: "Alpha University", imageUrl: "" }]),
        isError: true,
      })
      const { getByTestId } = await render(<SchoolPickerScreen />)
      const list = getByTestId("onboarding-school-content")
        .children[0] as unknown as {
        props: { contentContainerStyle: StyleProp<ViewStyle> }
      }
      expect(
        StyleSheet.flatten(list.props.contentContainerStyle),
      ).toMatchObject({
        paddingTop:
          os === "ios"
            ? PageRhythm.contentTopLargeTitle
            : PageRhythm.contentTop,
        paddingBottom: PageRhythm.contentBottom,
      })
      expect(
        StyleSheet.flatten(
          getByTestId("onboarding-school-cached-error").props.style,
        ).marginBottom,
      ).toBe(PageRhythm.sectionGap)
    })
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
      searchBar().onCancelButtonPress?.()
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
      searchBar().onClose?.()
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

  it("refreshes the loaded list on pull with a selection haptic", async () => {
    const refetch = jest.fn()
    mockUseSchools.mockReturnValue(
      ready([{ id: "a", name: "Alpha University", imageUrl: "" }], refetch),
    )
    const selection = jest.spyOn(haptics, "selection")
    const { getByTestId } = await render(<SchoolPickerScreen />)
    const list = getByTestId("onboarding-school-content")
      .children[0] as unknown as {
      props: { refreshControl: { props: { onRefresh: () => void } } }
    }

    await act(async () => list.props.refreshControl.props.onRefresh())
    expect(selection).toHaveBeenCalledTimes(1)
    expect(refetch).toHaveBeenCalledTimes(1)
    selection.mockRestore()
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
