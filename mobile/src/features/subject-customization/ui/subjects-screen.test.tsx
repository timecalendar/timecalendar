import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { router } from "expo-router"
import { Alert } from "react-native"

import { PaneProvider } from "@/design"
import {
  useDistinctSubjects,
  useSubjectActions,
} from "@/features/subject-customization/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock, typeInSearchBar } from "@/test-support/stack-toolbar"
import { customizedEntry, subjectEntry } from "@/test-support/subject-entries"

import { SubjectsScreen, SubjectsView } from "./subjects-screen"

jest.mock("@/features/subject-customization/data", () => ({
  ...jest.requireActual("@/features/subject-customization/data/apply"),
  ...jest.requireActual("@/features/subject-customization/data/subjects"),
  useDistinctSubjects: jest.fn(),
  useSubjectActions: jest.fn(),
}))

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const mockUseDistinctSubjects = useDistinctSubjects as jest.Mock
const mockUseSubjectActions = useSubjectActions as jest.Mock
const resetAll = jest.fn(() => Promise.resolve(true))

beforeEach(async () => {
  await i18n.changeLanguage("en")
  jest.clearAllMocks()
  stackToolbarMock.reset()
  mockUseSubjectActions.mockReturnValue({ resetAll, failed: false })
  mockUseDistinctSubjects.mockReturnValue({
    loaded: true,
    subjects: [customizedEntry(), subjectEntry()],
  })
})

describe.each(["ios", "android"] as const)(
  "SubjectsScreen on %s",
  (platform) => {
    usePlatform(platform)

    it("pins customized subjects above the rest, with name, code and note", async () => {
      await render(<SubjectsScreen />)
      expect(stackToolbarMock.screenOptions.title).toBe("Subjects & colors")
      expect(
        screen.getByTestId("subjects-customized-section"),
      ).toBeOnTheScreen()
      expect(screen.getByTestId("subjects-all-section")).toBeOnTheScreen()
      const rows = screen
        .getAllByTestId(/^subjects-row-[^-]+$/)
        .map((row) => row.props.testID)
      expect(rows).toEqual([
        "subjects-row-inf3042_gr2_td_s1",
        "subjects-row-mat101",
      ])
      expect(screen.getByText("💻 Algorithmique")).toBeOnTheScreen()
      expect(screen.getByText("INF3042_GR2_TD_S1")).toBeOnTheScreen()
      expect(screen.getByText("Bât. Nautibus, apporter PC")).toBeOnTheScreen()
      expect(screen.getByText("MAT101")).toBeOnTheScreen()
    })

    it("opens the editor sheet for a row", async () => {
      await render(<SubjectsScreen />)
      await fireEvent.press(screen.getByTestId("subjects-row-mat101"))
      expect(router.push).toHaveBeenCalledWith({
        pathname: "/subject-editor",
        params: { key: "mat101" },
      })
    })

    it("filters from the header search bar", async () => {
      await render(<SubjectsScreen />)
      await act(() => typeInSearchBar("algo"))
      expect(screen.getByText("💻 Algorithmique")).toBeOnTheScreen()
      expect(screen.queryByText("MAT101")).toBeNull()
      await act(() => typeInSearchBar("physique"))
      expect(screen.getByTestId("subjects-no-results")).toBeOnTheScreen()
    })
  },
)

describe("SubjectsScreen states", () => {
  usePlatform("ios")

  it("shows the loading state before the first read", async () => {
    mockUseDistinctSubjects.mockReturnValue({ loaded: false, subjects: [] })
    await render(<SubjectsScreen />)
    expect(screen.getByTestId("subjects-loading")).toBeOnTheScreen()
  })

  it("shows the empty state without search or menu", async () => {
    mockUseDistinctSubjects.mockReturnValue({ loaded: true, subjects: [] })
    await render(<SubjectsScreen />)
    expect(screen.getByTestId("subjects-empty")).toBeOnTheScreen()
    expect(screen.queryByTestId("stack-search-bar")).toBeNull()
    expect(screen.queryByTestId("toolbar-menu")).toBeNull()
  })

  it("offers no reset-all menu when nothing is customized", async () => {
    mockUseDistinctSubjects.mockReturnValue({
      loaded: true,
      subjects: [subjectEntry()],
    })
    await render(<SubjectsScreen />)
    expect(screen.queryByTestId("toolbar-menu")).toBeNull()
    expect(screen.getByTestId("subjects-all-section-footer")).toBeOnTheScreen()
    expect(screen.queryByTestId("subjects-customized-section")).toBeNull()
  })

  it("shows an error page when a read fails", async () => {
    mockUseDistinctSubjects.mockReturnValue({
      loaded: false,
      subjects: [],
      error: new Error("read"),
    })
    await render(<SubjectsScreen />)
    expect(screen.getByTestId("subjects-load-error")).toBeOnTheScreen()
    expect(screen.queryByTestId("stack-search-bar")).toBeNull()
  })

  it.each([
    ["en", "Header"],
    ["en", "Footer"],
    ["fr", "Header"],
    ["fr", "Footer"],
  ])(
    "in %s, hides a course named %s when the search is for another one",
    async (language, title) => {
      await i18n.changeLanguage(language)
      const consoleError = jest.spyOn(console, "error").mockReturnValue()
      const course = (name: string) =>
        subjectEntry({ key: name.toLowerCase(), rawTitle: name, title: name })
      mockUseDistinctSubjects.mockReturnValue({
        loaded: true,
        subjects: [course("Algèbre"), course(title), course("Physique")],
      })
      await render(<SubjectsScreen />)
      expect(screen.getByText(title)).toBeOnTheScreen()

      await act(() => typeInSearchBar("physique"))
      expect(screen.getByText("Physique")).toBeOnTheScreen()
      expect(screen.queryByText(title)).toBeNull()
      expect(consoleError).not.toHaveBeenCalled()
      consoleError.mockRestore()
    },
  )

  it("lists a subject no longer in the calendars", async () => {
    mockUseDistinctSubjects.mockReturnValue({
      loaded: true,
      subjects: [
        subjectEntry({
          occurrences: 0,
          feedColor: undefined,
          color: undefined,
          customized: true,
        }),
      ],
    })
    await render(<SubjectsScreen />)
    expect(screen.getByText("Not in your calendars")).toBeOnTheScreen()
  })

  it("resets every subject after confirming", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
    await render(<SubjectsScreen />)
    await fireEvent.press(
      within(screen.getByTestId("toolbar-menu")).getByRole("menuitem", {
        name: "Reset all subjects",
      }),
    )
    const [title, , buttons] = alert.mock.lastCall ?? []
    expect(title).toBe("Reset all subjects?")
    expect(resetAll).not.toHaveBeenCalled()
    await act(async () => buttons?.[1]?.onPress?.())
    expect(resetAll).toHaveBeenCalledTimes(1)
    alert.mockRestore()
  })

  it("surfaces a failed write", async () => {
    mockUseSubjectActions.mockReturnValue({ resetAll, failed: true })
    await render(<SubjectsScreen />)
    expect(screen.getByTestId("subjects-error")).toBeOnTheScreen()
  })

  it("renders PaneHeader in pane presentation without Stack.Screen", async () => {
    const onClose = jest.fn()
    await render(
      <PaneProvider presentation="pane" role="main" onClose={onClose}>
        <SubjectsView />
      </PaneProvider>,
    )
    expect(screen.getByTestId("subjects-pane-header")).toBeOnTheScreen()
    expect(stackToolbarMock.screenOptions.title).toBeUndefined()
    await fireEvent.press(screen.getByTestId("subjects-pane-header-close"))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
