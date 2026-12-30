import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { router } from "expo-router"
import { AppState, StyleSheet } from "react-native"

import { PaneProvider } from "@/design"
import {
  buildSearchDocuments,
  type SearchIndex,
  useSearchIndex,
} from "@/features/search/data"
import { getRecentSearches } from "@/features/search/store"
import i18n from "@/i18n"
import { remove, setString, STORAGE_KEYS } from "@/storage"
import {
  checklistRow,
  personalRow,
  sources,
  syncedRow,
} from "@/test-support/search-fixtures"
import { stackToolbarMock, typeInSearchBar } from "@/test-support/stack-toolbar"
import { WorkspaceProvider } from "@/workspace"

import { SearchScreen, SearchView } from "./search-screen"

jest.mock("expo-router", () => {
  const { mockStack } = jest.requireActual("@/test-support/stack-toolbar")
  return {
    router: { push: jest.fn() },
    Stack: mockStack,
    useNavigation: () => ({
      addListener: (_event: string, listener: () => void) => {
        mockFocusListener = listener
        return () => {}
      },
    }),
  }
})
let mockFocusListener: (() => void) | undefined

jest.mock("@/features/search/data", () => ({
  ...jest.requireActual("@/features/search/data"),
  useSearchIndex: jest.fn(),
}))
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))
jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: () => true,
}))

const mockUseSearchIndex = jest.mocked(useSearchIndex)
const mockPush = jest.mocked(router.push)

const HOUR = 3_600_000
const at = (hoursFromNow: number) =>
  new Date(Date.now() + hoursFromNow * HOUR).toISOString()

function index(overrides: Partial<SearchIndex> = {}): SearchIndex {
  return {
    documents: buildSearchDocuments(
      sources({
        syncedRows: [
          syncedRow({
            uid: "eco-next",
            title: "Économie générale",
            location: "Amphi Érasme",
            teachers: '["Mme Dupré"]',
            startsAt: at(48),
            endsAt: at(50),
          }),
          syncedRow({
            uid: "eco-past",
            title: "Économie générale",
            startsAt: at(-72),
            endsAt: at(-70),
          }),
          syncedRow({
            uid: "partiel",
            title: "Partiel d'analyse",
            type: "exam",
            startsAt: at(96),
            endsAt: at(98),
          }),
          syncedRow({
            uid: "chimie",
            title: "Chimie",
            color: "#AA3355",
            startsAt: at(24),
            endsAt: at(26),
          }),
        ],
        personalRows: [
          personalRow({
            uid: "sport",
            title: "Sport",
            startsAt: at(30),
            endsAt: at(31),
          }),
        ],
        checklistRows: [
          checklistRow({ eventUid: "chimie", content: "Apporter la blouse" }),
        ],
      }),
    ),
    ready: true,
    error: undefined,
    ...overrides,
  }
}

beforeEach(async () => {
  stackToolbarMock.reset()
  mockUseSearchIndex.mockReturnValue(index())
  remove(STORAGE_KEYS.recentSearches)
  await i18n.changeLanguage("en")
})

afterAll(async () => {
  await i18n.changeLanguage("en")
})

const resultIds = () =>
  screen
    .queryAllByTestId(/^search-result-(?!accent)/)
    .map((row) => row.props.testID.replace("search-result-", ""))

describe("SearchScreen", () => {
  it("titles the page and mounts a focused native search field", async () => {
    await render(<SearchScreen />)
    expect(stackToolbarMock.screenOptions.title).toBe("Search")
    expect(stackToolbarMock.searchBar).toMatchObject({
      placeholder: "Classes, rooms, teachers, tasks",
      autoFocus: true,
    })
  })

  it("shows quick filters and no recents before typing", async () => {
    await render(<SearchScreen />)
    expect(screen.getByTestId("search-section-quick")).toBeTruthy()
    expect(screen.queryByTestId("search-section-recent")).toBeNull()
    expect(screen.getByText("Upcoming exams")).toBeTruthy()
    expect(screen.getByText("Classes with tasks")).toBeTruthy()
    expect(screen.getByText("Personal events")).toBeTruthy()
    expect(resultIds()).toEqual([])
  })

  it("starts with the Upcoming chip selected", async () => {
    await render(<SearchScreen />)
    expect(
      screen.getByTestId("search-filter-upcoming").props.accessibilityState,
    ).toEqual({ checked: true })
    expect(
      screen.getByTestId("search-filter-all").props.accessibilityState,
    ).toEqual({
      checked: false,
    })
  })

  it("finds upcoming classes accent-insensitively and highlights the match", async () => {
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("economie"))
    expect(screen.getByTestId("search-section-upcoming")).toBeTruthy()
    expect(resultIds()).toEqual(["eco-next"])
    const row = screen.getByTestId("search-result-eco-next")
    const [highlight] = within(row).getAllByTestId("list-row-highlight")
    expect(highlight?.props.children).toBe("Économie")
    // In two days: neither Today nor Tomorrow, so a short weekday + day. At the
    // end of December, that day is in another year, and the row says which one.
    expect(row.props.accessibilityValue.text).toMatch(
      /^[A-Z][a-z]{2} \d{1,2}( Jan \d{4})?$/,
    )
    expect(within(row).getByText("Amphi Érasme, Mme Dupré")).toBeTruthy()
  })

  it("lists past classes once Upcoming is turned off", async () => {
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("économie"))
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-filter-upcoming")),
    )
    expect(screen.getByTestId("search-section-past")).toBeTruthy()
    expect(resultIds()).toEqual(["eco-next", "eco-past"])
  })

  it("selects All, clearing every filter", async () => {
    await render(<SearchScreen />)
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-filter-all")),
    )
    expect(
      screen.getByTestId("search-filter-all").props.accessibilityState,
    ).toEqual({
      checked: true,
    })
    expect(
      screen.getByTestId("search-filter-upcoming").props.accessibilityState,
    ).toEqual({ checked: false })
  })

  it("groups checklist-only matches under In your tasks", async () => {
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("blouse"))
    expect(screen.getByTestId("search-section-tasks")).toBeTruthy()
    const row = screen.getByTestId("search-result-chimie")
    expect(within(row).getByText(/To do: Apporter la/)).toBeTruthy()
    expect(
      within(row)
        .getAllByTestId("list-row-highlight")
        .map((span) => span.props.children),
    ).toEqual(["blouse"])
    expect(
      StyleSheet.flatten(
        within(row).getByTestId("search-result-accent", {
          includeHiddenElements: true,
        }).props.style,
      ).backgroundColor,
    ).toBe("#AA3355")
  })

  it("marks exams and opens the quick exam filter", async () => {
    await render(<SearchScreen />)
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-quick-exams")),
    )
    expect(resultIds()).toEqual(["partiel"])
    expect(
      within(screen.getByTestId("search-result-partiel")).getByText("Exam"),
    ).toBeTruthy()
    expect(
      screen.getByTestId("search-filter-exams").props.accessibilityState,
    ).toEqual({ checked: true })
  })

  it("lists personal events and events with tasks from the quick filters", async () => {
    await render(<SearchScreen />)
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-quick-personal")),
    )
    expect(resultIds()).toEqual(["sport"])
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-filter-personal")),
    )
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-filter-withTasks")),
    )
    expect(resultIds()).toEqual(["chimie"])
    expect(screen.getByText("1 task to do")).toBeTruthy()
  })

  it("opens event details and remembers the query", async () => {
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("Chimie"))
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-result-chimie")),
    )
    expect(mockPush).toHaveBeenCalledWith("/event-details/chimie")
    expect(getRecentSearches()).toEqual(["Chimie"])
  })

  it("records a submitted search", async () => {
    await render(<SearchScreen />)
    await act(async () =>
      (
        stackToolbarMock.searchBar as unknown as {
          onSearchButtonPress: (event: {
            nativeEvent: { text: string }
          }) => void
        }
      ).onSearchButtonPress({ nativeEvent: { text: "Partiel" } }),
    )
    expect(getRecentSearches()).toEqual(["Partiel"])
  })

  it("recalls and clears recent searches", async () => {
    setString(STORAGE_KEYS.recentSearches, JSON.stringify(["Chimie", "Sport"]))
    await render(<SearchScreen />)
    expect(screen.getByTestId("search-section-recent")).toBeTruthy()
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-recent-Chimie")),
    )
    expect(resultIds()).toEqual(["chimie"])
    await act(async () => typeInSearchBar(""))
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-recent-clear")),
    )
    expect(screen.queryByTestId("search-section-recent")).toBeNull()
  })

  it("shows an empty state for no results", async () => {
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("introuvable"))
    expect(screen.getByTestId("search-no-results")).toBeTruthy()
    expect(screen.getByText("No results")).toBeTruthy()
  })

  it("offers past matches when nothing upcoming matches", async () => {
    mockUseSearchIndex.mockReturnValue(
      index({
        documents: buildSearchDocuments(
          sources({
            syncedRows: [
              syncedRow({
                uid: "old-1",
                title: "Anglais",
                startsAt: at(-50),
                endsAt: at(-49),
              }),
              syncedRow({
                uid: "old-2",
                title: "Anglais",
                startsAt: at(-30),
                endsAt: at(-29),
              }),
            ],
          }),
        ),
      }),
    )
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("anglais"))
    expect(screen.getByTestId("search-past-hint")).toBeTruthy()
    expect(screen.getByText("2 past events match.")).toBeTruthy()
    expect(
      screen.getByTestId("search-show-past").props.accessibilityLabel,
    ).toBe("Show all, including 2 past events")
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-show-past")),
    )
    expect(resultIds()).toEqual(["old-2", "old-1"])
    expect(
      screen.getByTestId("search-filter-upcoming").props.accessibilityState,
    ).toEqual({ checked: false })
  })

  it("keeps the plain empty state when no past event matches either", async () => {
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("introuvable"))
    expect(screen.queryByTestId("search-past-hint")).toBeNull()
  })

  it("translates the past hint in French", async () => {
    await i18n.changeLanguage("fr")
    await render(<SearchScreen />)
    // "Économie générale" has one past session; filter to it with "Tout" off.
    await act(async () => typeInSearchBar("economie"))
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-filter-exams")),
    )
    expect(screen.getByTestId("search-no-results")).toBeTruthy()
    await act(async () =>
      fireEvent.press(screen.getByTestId("search-filter-exams")),
    )
    mockUseSearchIndex.mockReturnValue(
      index({
        documents: buildSearchDocuments(
          sources({
            syncedRows: [
              syncedRow({
                uid: "old",
                title: "Économie",
                startsAt: at(-5),
                endsAt: at(-4),
              }),
            ],
          }),
        ),
      }),
    )
    await act(async () => typeInSearchBar("économie "))
    expect(screen.getByText("Rien à venir")).toBeTruthy()
    expect(screen.getByText("1 résultat passé correspond.")).toBeTruthy()
    expect(screen.getByText("Tout afficher")).toBeTruthy()
  })

  it("clears the query from the native cancel button", async () => {
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("chimie"))
    await act(async () => stackToolbarMock.searchBar?.onCancelButtonPress?.())
    expect(screen.getByTestId("search-section-quick")).toBeTruthy()
  })

  it("shows loading while the index is first read", async () => {
    mockUseSearchIndex.mockReturnValue(index({ documents: [], ready: false }))
    await render(<SearchScreen />)
    await act(async () => typeInSearchBar("chimie"))
    expect(screen.getByTestId("search-loading")).toBeTruthy()
  })

  it("surfaces a read error", async () => {
    mockUseSearchIndex.mockReturnValue(index({ error: new Error("boom") }))
    await render(<SearchScreen />)
    expect(screen.getByTestId("search-error")).toBeTruthy()
  })

  it("re-reads the clock on focus and on return to the foreground", async () => {
    // jest-expo's AppState.addEventListener is already a mock: read the
    // listener from its calls instead of replacing its implementation.
    const addListener = jest.mocked(AppState.addEventListener)
    const before = addListener.mock.calls.length
    await render(<SearchScreen />)
    const [, listener] = addListener.mock.calls[before] ?? []
    await act(async () => mockFocusListener?.())
    await act(async () => listener?.("active"))
    await act(async () => listener?.("background"))
    expect(screen.getByTestId("search-section-quick")).toBeTruthy()
  })

  it("is translated in French", async () => {
    await i18n.changeLanguage("fr")
    await render(<SearchScreen />)
    expect(screen.getByText("Prochains examens")).toBeTruthy()
    expect(screen.getByText("À venir")).toBeTruthy()
    await act(async () => typeInSearchBar("economie"))
    expect(screen.getByText("Cours à venir")).toBeTruthy()
  })

  it("renders PaneHeader with inline TextField and preserves query in workspace state", async () => {
    const onClose = jest.fn()
    const { rerender } = await render(
      <WorkspaceProvider>
        <PaneProvider presentation="pane" role="companion" onClose={onClose}>
          <SearchView />
        </PaneProvider>
      </WorkspaceProvider>,
    )
    expect(screen.getByTestId("search-pane-header")).toBeTruthy()
    expect(stackToolbarMock.searchBar).toBeNull()
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("search-pane-input"), "chimie")
    })
    expect(resultIds()).toEqual(["chimie"])
    await fireEvent.press(screen.getByTestId("search-pane-header-close"))
    expect(onClose).toHaveBeenCalledTimes(1)

    // Unmounting and remounting simulates a fold/unfold transition.
    await rerender(<WorkspaceProvider>{null}</WorkspaceProvider>)
    await rerender(
      <WorkspaceProvider>
        <PaneProvider presentation="pane" role="companion" onClose={onClose}>
          <SearchView />
        </PaneProvider>
      </WorkspaceProvider>,
    )
    expect(screen.getByTestId("search-pane-input").props.value).toBe("chimie")
    expect(resultIds()).toEqual(["chimie"])
  })
})
