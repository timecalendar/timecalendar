import { act, fireEvent, render, within } from "@testing-library/react-native"
import { router, Stack, useIsFocused, useLocalSearchParams } from "expo-router"
import { AccessibilityInfo, StyleSheet } from "react-native"

import { haptics } from "@/design"
import type {
  ExportGuideCatalogue,
  ExportGuidePinnedSnapshot,
  ExportGuideProvider,
} from "@/features/export-guides/data"
import {
  type ImportJourneyAction,
  importJourneyReducer,
  type ImportJourneyState,
  useImportDraft,
} from "@/features/onboarding/draft"
import i18n from "@/i18n"
import { Colors } from "@/theme"

import GuidePageScreen from "./guide-page-screen"
import ProviderSelectionScreen from "./provider-selection-screen"

const mockLoad = jest.fn()
const mockRetry = jest.fn()
let mockBusy = false
let mockScheme: "light" | "dark" = "light"
let mockFontScale = 1

const pagerMock = (
  jest.requireMock("react-native-pager-view") as {
    __pagerMock: { setPage: jest.Mock; setPageWithoutAnimation: jest.Mock }
  }
).__pagerMock

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  Stack: { Screen: jest.fn(() => null), SearchBar: jest.fn(() => null) },
  useIsFocused: jest.fn(() => true),
  useLocalSearchParams: jest.fn(() => ({ pageIndex: "0" })),
}))
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 320,
    height: 480,
    scale: 2,
    fontScale: mockFontScale,
  }),
}))
jest.mock("@/features/onboarding/draft", () => ({
  ...jest.requireActual("@/features/onboarding/draft"),
  useImportDraft: jest.fn(),
}))
jest.mock("./use-export-guide-load", () => ({
  exportGuideLocale: () => "en",
  useExportGuideLoad: () => ({
    locale: "en",
    busy: mockBusy,
    load: mockLoad,
    retry: mockRetry,
  }),
}))
jest.mock("./telemetry", () => ({
  recordExportGuideInvariant: jest.fn(),
}))
const mockSymbolView = jest.fn()
jest.mock("expo-symbols", () => ({
  SymbolView: (props: { testID?: string }) => {
    mockSymbolView(props)
    const { createElement } =
      jest.requireActual<typeof import("react")>("react")
    const { View } =
      jest.requireActual<typeof import("react-native")>("react-native")
    return createElement(View, { testID: props.testID })
  },
}))
jest.mock("expo-image", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native")
  return { Image: View }
})

const mockUseImportDraft = useImportDraft as jest.Mock
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockUseIsFocused = useIsFocused as jest.Mock
const mockStackScreen = Stack.Screen as unknown as jest.Mock
const dispatch = jest.fn()

const snapshot: ExportGuidePinnedSnapshot = {
  locale: "en",
  catalogueVersion: "v1",
  providerSlug: "future-provider",
  providerLabel: "Future Provider",
  reason: "exact",
  pages: [
    {
      title: "<b>Literal heading</b>",
      description: "[Not a link](javascript:alert(1))",
      image: {
        url: "https://assets.example.com/page.png",
        mimeType: "image/png",
        byteSize: 10,
        width: 100,
        height: 100,
        altText: "Open the export menu",
        caption: "The menu is beside Settings",
      },
    },
    { title: "Second", description: "Finish" },
  ],
}

beforeEach(async () => {
  jest.clearAllMocks()
  mockBusy = false
  mockScheme = "light"
  mockFontScale = 1
  mockUseLocalSearchParams.mockReturnValue({ pageIndex: "0" })
  mockUseIsFocused.mockReturnValue(true)
  await i18n.changeLanguage("en")
  jest
    .spyOn(AccessibilityInfo, "setAccessibilityFocus")
    .mockImplementation(() => undefined)
})

afterEach(() => jest.restoreAllMocks())

describe("GuidePageScreen", () => {
  it("recovers page zero to an incomplete listed Connect gate", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "draft",
        draft: {
          institution: {
            kind: "listed",
            school: {
              intranetUrl: "https://example.com/connect",
              exportGuide: {
                providerSlug: "future-provider",
                requireProgramme: false,
                requireConnect: true,
                catalogueVersion: "v1",
              },
            },
          },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
      },
      dispatch,
    })

    const view = await render(<GuidePageScreen />)
    expect(view.getByText("Loading the export guide…")).toBeTruthy()
    expect(mockStackScreen).toHaveBeenCalledWith(
      expect.objectContaining({
        options: { title: "Export timetable" },
      }),
      undefined,
    )
    expect(mockLoad).not.toHaveBeenCalled()
    expect(router.replace).toHaveBeenCalledWith("/onboarding/connect")
  })

  it("fires one view and one focus move per shown page, never from a background page (G3-M17)", async () => {
    const guideState = (visitedThrough: number) => ({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough,
      },
      dispatch,
    })
    mockUseImportDraft.mockReturnValue(guideState(0))
    const view = await render(<GuidePageScreen />)
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(1)

    // A new journey state object for the same page re-renders, not re-focuses.
    mockUseImportDraft.mockReturnValue(guideState(0))
    await view.rerender(<GuidePageScreen />)
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(1)

    // Page 1 pushed on top: page 0 is now a background page and its journey
    // state changes, but it does not steal accessibility focus.
    mockUseIsFocused.mockReturnValue(false)
    mockUseImportDraft.mockReturnValue(guideState(1))
    await view.rerender(<GuidePageScreen />)
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(1)

    // Back to page 0: a genuine new focus.
    mockUseIsFocused.mockReturnValue(true)
    await view.rerender(<GuidePageScreen />)
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(2)
  })

  it("renders server strings inertly with localized progress and pages in place", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    expect(view.queryByText("<b>Literal heading</b>")).toBeNull()
    expect(view.getByText("[Not a link](javascript:alert(1))")).toBeTruthy()
    expect(view.queryByRole("link")).toBeNull()
    expect(view.queryByRole("header")).toBeNull()
    expect(view.getByTestId("export-guide-progress")).toHaveTextContent(
      "Page 1 of 2",
    )
    expect(mockStackScreen).toHaveBeenLastCalledWith(
      expect.objectContaining({
        options: { title: "<b>Literal heading</b>" },
      }),
      undefined,
    )
    const focusTarget = view.getByLabelText(
      "<b>Literal heading</b>, Page 1 of 2",
    )
    expect(focusTarget.props.accessibilityRole).toBeUndefined()
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(1)
    expect(
      StyleSheet.flatten(view.getByTestId("export-guide-next").props.style),
    ).toEqual(expect.objectContaining({ minHeight: expect.any(Number) }))
    await fireEvent.press(view.getByTestId("export-guide-next"))
    // Next pages the pager in place: no screen is pushed per step.
    expect(pagerMock.setPage).toHaveBeenCalledWith(1)
    expect(dispatch).toHaveBeenCalledWith({ type: "visit-page", pageIndex: 1 })
    expect(router.push).not.toHaveBeenCalled()
    expect(view.getByTestId("export-guide-progress")).toHaveTextContent(
      "Page 2 of 2",
    )
    expect(mockStackScreen).toHaveBeenLastCalledWith(
      expect.objectContaining({ options: { title: "Second" } }),
      undefined,
    )
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(2)
    expect(view.getByText("Continue to import")).toBeTruthy()
  })

  it("treats a forward swipe as a visit and a backward swipe as a page change only", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    await fireEvent(view.getByTestId("export-guide-pager"), "pageSelected", {
      nativeEvent: { position: 1 },
    })
    expect(dispatch).toHaveBeenCalledWith({ type: "visit-page", pageIndex: 1 })
    expect(view.getByTestId("export-guide-progress")).toHaveTextContent(
      "Page 2 of 2",
    )

    dispatch.mockClear()
    await fireEvent(view.getByTestId("export-guide-pager"), "pageSelected", {
      nativeEvent: { position: 0 },
    })
    expect(dispatch).not.toHaveBeenCalled()
    expect(view.getByTestId("export-guide-progress")).toHaveTextContent(
      "Page 1 of 2",
    )
  })

  it("pins Next in a footer outside the page scroll with a step indicator", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    const footer = view.getByTestId("export-guide-footer")
    expect(within(footer).getByTestId("export-guide-next")).toBeTruthy()
    expect(
      within(view.getByTestId("export-guide-page-scroll")).queryByTestId(
        "export-guide-next",
      ),
    ).toBeNull()
    expect(
      within(footer).getByTestId("export-guide-page-dots", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    expect(view.queryByTestId("export-guide-visible-back")).toBeNull()
  })

  it("renders the complete French shell for a French pinned page", async () => {
    await i18n.changeLanguage("fr")
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "Établissement" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot: { ...snapshot, locale: "fr" },
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    expect(
      view.getByLabelText("<b>Literal heading</b>, Page 1 sur 2"),
    ).toBeTruthy()
    expect(view.getByText("Suivant")).toBeTruthy()
    expect(mockStackScreen).toHaveBeenLastCalledWith(
      expect.objectContaining({
        options: { title: "<b>Literal heading</b>" },
      }),
      undefined,
    )
  })

  it("uses dark tokens without replacing native Stack chrome", async () => {
    mockScheme = "dark"
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    expect(
      StyleSheet.flatten(view.getByTestId("export-guide-page").props.style),
    ).toEqual(
      expect.objectContaining({ backgroundColor: Colors.dark.background }),
    )
    expect(
      StyleSheet.flatten(
        view.getByTestId("export-guide-page-dot-0", {
          includeHiddenElements: true,
        }).props.style,
      ),
    ).toEqual(expect.objectContaining({ backgroundColor: Colors.dark.primary }))
    expect(mockStackScreen).toHaveBeenCalled()
  })

  it("keeps the largest text layout scrollable with reachable actions", async () => {
    mockFontScale = 3
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    expect(view.getByTestId("export-guide-page-scroll")).toBeTruthy()
    expect(view.getByTestId("export-guide-next")).toBeEnabled()
  })

  /** The screen over the real journey, on a catalogue with both ADE guides. */
  const openAdeGuide = async (providerSlug: string) => {
    const guide = (slug: string) => ({ ...snapshot, providerSlug: slug })
    let state: ImportJourneyState = {
      phase: "draft",
      draft: {
        institution: { kind: "unlisted", schoolName: "School" },
        calendarName: "",
      },
      draftRevision: 1,
      gateProgress: "programme",
    }
    const send = (action: ImportJourneyAction) => {
      state = importJourneyReducer(state, action)
    }
    const startGuide = () =>
      send({
        type: "start-guide",
        snapshot: guide(providerSlug),
        variants: [guide("ade-share"), guide("ade-export")],
        draftRevision: state.draftRevision,
      })
    startGuide()
    mockUseImportDraft.mockImplementation(() => ({ state, dispatch: send }))
    const view = await render(<GuidePageScreen />)
    const refresh = () => view.rerender(<GuidePageScreen />)
    return { view, send, startGuide, refresh, journey: () => state }
  }

  it("asks which screen is theirs when two guides share a name", async () => {
    const { view, refresh, journey } = await openAdeGuide("ade")
    expect(view.queryByTestId("export-guide-pager")).toBeNull()

    await fireEvent.press(
      view.getByRole("button", {
        name: "Checkboxes on the left, share icon at the top",
      }),
    )
    await refresh()
    expect(view.getByTestId("export-guide-pager")).toBeOnTheScreen()
    expect(journey()).toMatchObject({ snapshot: { providerSlug: "ade-share" } })

    await fireEvent.press(view.getByTestId("export-guide-next"))
    await refresh()
    await fireEvent.press(view.getByTestId("export-guide-other-screen"))
    await refresh()
    expect(view.queryByTestId("export-guide-pager")).toBeNull()

    // The same one again: it was left on its last page.
    jest.mocked(AccessibilityInfo.setAccessibilityFocus).mockClear()
    await fireEvent.press(
      view.getByRole("button", {
        name: "Checkboxes on the left, share icon at the top",
      }),
    )
    await refresh()
    expect(view.getByTestId("export-guide-progress")).toHaveTextContent(
      "Page 1 of 2",
    )
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(1)

    // Left on its first page this time: the screen reader goes to it again.
    await fireEvent.press(view.getByTestId("export-guide-other-screen"))
    await refresh()
    await fireEvent.press(
      view.getByRole("button", {
        name: "Checkboxes on the left, share icon at the top",
      }),
    )
    await refresh()
    expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(2)

    await fireEvent.press(view.getByTestId("export-guide-other-screen"))
    await refresh()
    await fireEvent.press(
      view.getByRole("button", {
        name: "Folders on the left, icons at the bottom",
      }),
    )
    await refresh()
    expect(view.getByTestId("export-guide-pager")).toBeOnTheScreen()
    expect(journey()).toMatchObject({
      snapshot: { providerSlug: "ade-export" },
    })
  })

  it("starts again from the first page after the language changes", async () => {
    const { view, send, startGuide, refresh, journey } =
      await openAdeGuide("ade-share")
    await fireEvent.press(view.getByTestId("export-guide-next"))
    await refresh()
    expect(view.getByTestId("export-guide-progress")).toHaveTextContent(
      "Page 2 of 2",
    )

    // What a new language does: the guide is dropped, then loaded again.
    send({ type: "invalidate-guide" })
    startGuide()
    await refresh()
    expect(view.getByTestId("export-guide-progress")).toHaveTextContent(
      "Page 1 of 2",
    )

    await fireEvent.press(view.getByTestId("export-guide-next"))
    await refresh()
    expect(journey().phase).toBe("guide")
    await fireEvent.press(view.getByTestId("export-guide-next"))
    expect(journey().phase).toBe("completed")
  })

  it("leaves Back to the native Stack header", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    expect(mockStackScreen).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.not.objectContaining({ gestureEnabled: false }),
      }),
      undefined,
    )
    expect(view.queryByText("Back")).toBeNull()
  })

  it("degrades a failed image to one accessible text-only meaning", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 0,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    await fireEvent(view.getByTestId("export-guide-page-image"), "error")
    expect(view.getByTestId("export-guide-page-image-placeholder")).toBeTruthy()
    expect(view.getByRole("alert")).toBeTruthy()
    expect(view.getByText("The menu is beside Settings")).toBeTruthy()
    expect(view.getAllByText("Open the export menu")).toHaveLength(1)
    expect(view.getByTestId("export-guide-next")).toBeEnabled()
  })

  it("completes only the visited final page and pushes manual import", async () => {
    ;(useLocalSearchParams as jest.Mock).mockReturnValue({ pageIndex: "1" })
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "guide",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        snapshot,
        visitedThrough: 1,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    await fireEvent.press(view.getByTestId("export-guide-next"))
    expect(dispatch).toHaveBeenCalledWith({
      type: "complete-guide",
      pageIndex: 1,
    })
    expect(router.push).toHaveBeenCalledWith("/onboarding/import")
  })

  it.each([0, 1])(
    "continues from completed page %i after Back from manual import",
    async (pageIndex) => {
      mockUseLocalSearchParams.mockReturnValue({ pageIndex: String(pageIndex) })
      mockUseImportDraft.mockReturnValue({
        state: {
          phase: "completed",
          draft: {
            institution: { kind: "unlisted", schoolName: "School" },
            calendarName: "",
          },
          draftRevision: 1,
          gateProgress: "programme",
          snapshot,
          visitedThrough: 1,
          manualHandoff: "none",
        },
        dispatch,
      })
      const view = await render(<GuidePageScreen />)

      const title = snapshot.pages[pageIndex]!.title
      expect(mockStackScreen).toHaveBeenLastCalledWith(
        expect.objectContaining({ options: { title } }),
        undefined,
      )
      expect(view.queryByText(title)).toBeNull()
      expect(
        view.getByLabelText(`${title}, Page ${pageIndex + 1} of 2`),
      ).toBeTruthy()
      expect(AccessibilityInfo.setAccessibilityFocus).toHaveBeenCalledTimes(1)
      expect(view.getByTestId("export-guide-next")).toBeEnabled()
      await fireEvent.press(view.getByTestId("export-guide-next"))
      if (pageIndex === 0) {
        expect(pagerMock.setPage).toHaveBeenCalledWith(1)
        expect(router.push).not.toHaveBeenCalled()
      } else {
        expect(router.push).toHaveBeenCalledWith("/onboarding/import")
      }
      expect(dispatch).not.toHaveBeenCalled()
      expect(router.replace).not.toHaveBeenCalled()
    },
  )

  it("renders blocking recovery with a single retry and leaves Back to the header", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "blocked",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 2,
        gateProgress: "programme",
        locale: "en",
        selector: { kind: "active" },
        failure: "network",
        attempt: 1,
      },
      dispatch,
    })
    const view = await render(<GuidePageScreen />)

    expect(view.getByRole("header")).toBeTruthy()
    expect(
      view.getByText(
        /The guide is required before you can import your timetable\./,
      ),
    ).toBeTruthy()
    expect(mockStackScreen).toHaveBeenCalledWith(
      expect.objectContaining({
        options: { title: "Export timetable" },
      }),
      undefined,
    )
    await fireEvent.press(view.getByTestId("export-guide-retry"))
    expect(mockRetry).toHaveBeenCalledTimes(1)
    expect(view.queryByTestId("export-guide-back")).toBeNull()
  })

  it.each([
    ["malformed", "1x", 1],
    ["negative", "-1", 1],
    ["out of range", "2", 1],
    ["ahead of contiguous progress", "1", 0],
  ])(
    "does not clamp a %s page index",
    async (_case, pageIndex, visitedThrough) => {
      mockUseLocalSearchParams.mockReturnValue({ pageIndex })
      mockUseImportDraft.mockReturnValue({
        state: {
          phase: "guide",
          draft: {
            institution: { kind: "unlisted", schoolName: "School" },
            calendarName: "",
          },
          draftRevision: 1,
          gateProgress: "programme",
          snapshot,
          visitedThrough,
        },
        dispatch,
      })
      await render(<GuidePageScreen />)
      expect(router.replace).toHaveBeenCalledWith("/onboarding/export-guide/0")
      expect(dispatch).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "complete-guide" }),
      )
    },
  )
})

describe("ProviderSelectionScreen", () => {
  it.each([
    [
      "loading",
      {
        phase: "draft",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
      },
    ],
    [
      "blocking error",
      {
        phase: "blocked",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        locale: "en",
        selector: { kind: "active" },
        failure: "network",
        attempt: 1,
      },
    ],
  ])("uses compact native chrome during %s", async (_label, state) => {
    mockUseImportDraft.mockReturnValue({ state, dispatch })
    await render(<ProviderSelectionScreen />)
    expect(mockStackScreen).toHaveBeenCalledWith(
      expect.objectContaining({ options: { title: "Export guide" } }),
      undefined,
    )
  })

  it("recovers a listed direct entry instead of loading forever", async () => {
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "draft",
        draft: {
          institution: {
            kind: "listed",
            school: {
              intranetUrl: null,
              exportGuide: {
                providerSlug: "future-provider",
                requireProgramme: false,
                requireConnect: false,
                catalogueVersion: "v1",
              },
            },
          },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
      },
      dispatch,
    })

    const view = await render(<ProviderSelectionScreen />)
    expect(view.toJSON()).toBeNull()
    expect(router.replace).toHaveBeenCalledWith("/onboarding/export-guide/0")
  })

  it("renders every ordered selectable provider without a client allowlist", async () => {
    const provider = {
      slug: "future-provider",
      label: "Future Provider",
      kind: "pages" as const,
      selectable: true,
      compatibility: { minClientSchema: 1, maxClientSchema: 1 },
      pages: snapshot.pages,
    }
    const generic = { ...provider, slug: "generic", label: "Generic" }
    const catalogue: ExportGuideCatalogue = {
      schemaVersion: 1,
      catalogueVersion: "v1",
      locale: "en",
      providers: [provider, generic],
      rejectedProviders: {},
    }
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "selecting-provider",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        locale: "en",
        catalogue,
        providers: [provider, generic],
      },
      dispatch,
    })
    const view = await render(<ProviderSelectionScreen />)
    expect(mockStackScreen).toHaveBeenCalledWith(
      expect.objectContaining({ options: { title: "Export guide" } }),
      undefined,
    )
    expect(
      view.getByText(
        "Choose the service your institution uses, then follow its export steps.",
      ),
    ).toBeTruthy()
    expect(view.queryByRole("header")).toBeNull()
    expect(
      view.getAllByRole("button").map((node) => node.props.accessibilityLabel),
    ).toEqual([
      "Future Provider",
      "Generic, Another service, or not sure which one",
    ])
    await fireEvent.press(
      view.getByTestId("export-guide-provider-future-provider"),
    )
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "start-guide" }),
    )
    expect(router.push).toHaveBeenCalledWith("/onboarding/export-guide/0")
  })

  it("leads a provider with its thumbnail and falls back to its monogram", async () => {
    const provider = {
      slug: "future-provider",
      label: "Future Provider",
      kind: "pages" as const,
      selectable: true,
      compatibility: { minClientSchema: 1, maxClientSchema: 1 },
      pages: snapshot.pages,
      thumbnail: { ...snapshot.pages[0]!.image!, altText: "Provider logo" },
    }
    mockUseImportDraft.mockReturnValue({
      state: {
        phase: "selecting-provider",
        draft: {
          institution: { kind: "unlisted", schoolName: "School" },
          calendarName: "",
        },
        draftRevision: 1,
        gateProgress: "programme",
        locale: "en",
        catalogue: {
          schemaVersion: 1,
          catalogueVersion: "v1",
          locale: "en",
          providers: [provider],
          rejectedProviders: {},
        },
        providers: [provider],
      },
      dispatch,
    })
    const view = await render(<ProviderSelectionScreen />)
    const row = view.getByTestId("export-guide-provider-future-provider")
    const image = within(row).getByTestId(
      "export-guide-provider-future-provider-thumbnail",
      { includeHiddenElements: true },
    )
    expect(image.props.source).toEqual({ uri: snapshot.pages[0]!.image!.url })
    expect(
      within(row).queryByTestId(
        "export-guide-provider-future-provider-thumbnail",
      ),
    ).toBeNull()
    expect(row.props.accessibilityLabel).toBe("Future Provider")
    await fireEvent(image, "error")
    expect(
      within(row).queryByTestId(
        "export-guide-provider-future-provider-thumbnail",
        { includeHiddenElements: true },
      ),
    ).toBeNull()
    expect(
      within(row).getByText("F", { includeHiddenElements: true }),
    ).toBeTruthy()
    expect(
      within(row).queryByText(/^Instructional image unavailable/, {
        includeHiddenElements: true,
      }),
    ).toBeNull()
  })

  const catalogueProvider = (
    slug: string,
    label: string,
    extra: Partial<ExportGuideProvider> = {},
  ): ExportGuideProvider => ({
    slug,
    label,
    kind: "pages",
    selectable: true,
    compatibility: { minClientSchema: 1, maxClientSchema: 1 },
    pages: snapshot.pages,
    ...extra,
  })
  const selectingState = (providers: readonly ExportGuideProvider[]) => ({
    phase: "selecting-provider",
    draft: {
      institution: { kind: "unlisted", schoolName: "School" },
      calendarName: "",
    },
    draftRevision: 1,
    gateProgress: "programme",
    locale: "en",
    catalogue: {
      schemaVersion: 1,
      catalogueVersion: "v1",
      locale: "en",
      providers,
      rejectedProviders: {},
    },
    providers,
  })
  const hidden = { includeHiddenElements: true } as const
  const generic = catalogueProvider("generic", "Other timetable")
  const schematicProviders = [
    catalogueProvider("ade", "ADE"),
    catalogueProvider("hplanning", "Hyperplanning"),
    catalogueProvider("celcat", "Celcat"),
  ]

  it("leads each named provider with its recognisable schematic, never a monogram", async () => {
    mockUseImportDraft.mockReturnValue({
      state: selectingState([generic, ...schematicProviders]),
      dispatch,
    })
    const view = await render(<ProviderSelectionScreen />)
    const named = view.getByTestId("export-guide-providers-named")

    for (const { slug } of schematicProviders) {
      const row = within(named).getByTestId(`export-guide-provider-${slug}`)
      const image = within(row).getByTestId(
        `export-guide-provider-${slug}-thumbnail`,
        hidden,
      )
      // Jest stubs a bundled PNG as its path: the provider's own packaged
      // schematic, not a remote URL and not a letter.
      expect(image.props.source).toEqual({
        testUri: expect.stringMatching(
          new RegExp(`assets/images/export-guides/${slug}\\.png$`),
        ),
      })
      expect(image.props.contentFit).toBe("cover")
      expect(
        within(row).queryByTestId(
          `export-guide-provider-${slug}-thumbnail-monogram`,
          hidden,
        ),
      ).toBeNull()
    }
    expect(
      within(named).queryByTestId("export-guide-provider-generic"),
    ).toBeNull()

    await fireEvent.press(view.getByTestId("export-guide-provider-ade"))
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "start-guide",
        snapshot: expect.objectContaining({
          providerSlug: "ade",
          reason: "exact",
        }),
      }),
    )
    expect(router.push).toHaveBeenCalledWith("/onboarding/export-guide/0")
  })

  it("sets Other timetable apart in its own section with a native icon", async () => {
    mockUseImportDraft.mockReturnValue({
      // The catalogue lists the catch-all first; the picker still puts it last.
      state: selectingState([generic, ...schematicProviders]),
      dispatch,
    })
    const view = await render(<ProviderSelectionScreen />)
    const section = view.getByTestId("export-guide-providers-other")
    const row = within(section).getByTestId("export-guide-provider-generic")

    expect(
      view.getAllByRole("button").map((node) => node.props.testID),
    ).toEqual([
      "export-guide-provider-ade",
      "export-guide-provider-hplanning",
      "export-guide-provider-celcat",
      "export-guide-provider-generic",
    ])
    expect(row.props.accessibilityLabel).toBe(
      "Other timetable, Another service, or not sure which one",
    )
    expect(within(row).queryByText("O", hidden)).toBeNull()
    expect(
      within(row).queryByTestId(
        "export-guide-provider-generic-thumbnail-tile",
        hidden,
      ),
    ).toBeNull()
    expect(mockSymbolView).toHaveBeenCalledWith(
      expect.objectContaining({ name: "questionmark.circle" }),
    )

    await fireEvent.press(row)
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "start-guide",
        snapshot: expect.objectContaining({
          providerSlug: "generic",
          reason: "generic",
        }),
      }),
    )
    expect(router.push).toHaveBeenCalledWith("/onboarding/export-guide/0")
  })

  it("prefers a catalogue thumbnail, then falls back to the bundled schematic", async () => {
    const url = snapshot.pages[0]!.image!.url
    mockUseImportDraft.mockReturnValue({
      state: selectingState([
        catalogueProvider("ade", "ADE", {
          thumbnail: { ...snapshot.pages[0]!.image!, altText: "ADE" },
        }),
        generic,
      ]),
      dispatch,
    })
    const view = await render(<ProviderSelectionScreen />)
    const row = view.getByTestId("export-guide-provider-ade")
    const remote = within(row).getByTestId(
      "export-guide-provider-ade-thumbnail",
      hidden,
    )
    expect(remote.props.source).toEqual({ uri: url })

    await fireEvent(remote, "error")
    const bundled = within(row).getByTestId(
      "export-guide-provider-ade-thumbnail",
      hidden,
    )
    expect(bundled.props.source).toEqual({
      testUri: expect.stringMatching(
        /assets\/images\/export-guides\/ade\.png$/,
      ),
    })
    expect(
      within(row).queryByTestId(
        "export-guide-provider-ade-thumbnail-monogram",
        hidden,
      ),
    ).toBeNull()
  })

  it("keeps Other timetable reachable while the search finds no named service", async () => {
    mockUseImportDraft.mockReturnValue({
      state: selectingState([...schematicProviders, generic]),
      dispatch,
    })
    const view = await render(<ProviderSelectionScreen />)
    const searchBar = Stack.SearchBar as unknown as jest.Mock
    const onChangeText = searchBar.mock.lastCall?.[0].onChangeText as (event: {
      nativeEvent: { text: string }
    }) => void

    await act(async () => onChangeText({ nativeEvent: { text: "hyper" } }))
    expect(view.getByTestId("export-guide-provider-hplanning")).toBeTruthy()
    expect(view.queryByTestId("export-guide-provider-ade")).toBeNull()
    expect(view.getByTestId("export-guide-provider-generic")).toBeTruthy()

    await act(async () => onChangeText({ nativeEvent: { text: "zzz" } }))
    expect(view.getByTestId("export-guide-providers-no-results")).toBeTruthy()
    expect(view.queryByTestId("export-guide-providers-named")).toBeNull()
    expect(view.getByTestId("export-guide-provider-generic")).toBeTruthy()

    await act(async () => onChangeText({ nativeEvent: { text: "other" } }))
    expect(view.queryByTestId("export-guide-providers-no-results")).toBeNull()
    expect(view.getByTestId("export-guide-provider-generic")).toBeTruthy()
  })

  const providerState = () => {
    const provider = {
      slug: "future-provider",
      label: "Future Provider",
      kind: "pages" as const,
      selectable: true,
      compatibility: { minClientSchema: 1, maxClientSchema: 1 },
      pages: snapshot.pages,
    }
    const ecole = { ...provider, slug: "ecole", label: "École Directe" }
    return {
      phase: "selecting-provider",
      draft: {
        institution: { kind: "unlisted", schoolName: "School" },
        calendarName: "",
      },
      draftRevision: 1,
      gateProgress: "programme",
      locale: "en",
      catalogue: {
        schemaVersion: 1,
        catalogueVersion: "v1",
        locale: "en",
        providers: [provider, ecole],
        rejectedProviders: {},
      },
      providers: [provider, ecole],
    }
  }

  it("filters providers accent-insensitively from the native search bar", async () => {
    mockUseImportDraft.mockReturnValue({ state: providerState(), dispatch })
    const view = await render(<ProviderSelectionScreen />)
    const searchBar = Stack.SearchBar as unknown as jest.Mock
    const onChangeText = searchBar.mock.lastCall?.[0].onChangeText as (event: {
      nativeEvent: { text: string }
    }) => void

    await act(async () => onChangeText({ nativeEvent: { text: "ecole" } }))
    expect(view.getByTestId("export-guide-provider-ecole")).toBeTruthy()
    expect(
      view.queryByTestId("export-guide-provider-future-provider"),
    ).toBeNull()

    await act(async () => onChangeText({ nativeEvent: { text: "zzz" } }))
    expect(view.getByTestId("export-guide-providers-no-results")).toBeTruthy()
  })

  it("reloads the catalogue on pull-to-refresh with a selection haptic", async () => {
    mockUseImportDraft.mockReturnValue({ state: providerState(), dispatch })
    mockLoad.mockReturnValue(Promise.resolve())
    const selection = jest.spyOn(haptics, "selection")
    const view = await render(<ProviderSelectionScreen />)
    const list = view.getByLabelText(
      "Choose the service your institution uses, then follow its export steps.",
    )

    await act(async () => list.props.refreshControl.props.onRefresh())
    expect(mockLoad).toHaveBeenCalledTimes(1)
    expect(selection).toHaveBeenCalledTimes(1)
  })
})
