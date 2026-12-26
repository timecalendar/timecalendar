import {
  act,
  fireEvent,
  render,
  screen,
  type RenderResult,
} from "@testing-library/react-native"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { getSubjectRecordId } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { router, useLocalSearchParams } from "expo-router"
import { Alert, StyleSheet } from "react-native"

import {
  useDistinctSubjects,
  useSubjectActions,
} from "@/features/subject-customization/data"
import i18n from "@/i18n"
import { getExams, resetMarks } from "@/test-support/class-marks"
import { inAccount } from "@/test-support/in-account"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { customizedEntry, subjectEntry } from "@/test-support/subject-entries"

import { SubjectEditorScreen } from "./subject-editor-screen"

jest.mock("@/features/class-marks/data", () =>
  jest.requireActual<object>("@/test-support/class-marks"),
)
jest.mock("@/features/subject-customization/data", () => ({
  ...jest.requireActual("@/features/subject-customization/data/types"),
  ...jest.requireActual("@/features/subject-customization/data/emojis"),
  useDistinctSubjects: jest.fn(),
  useSubjectActions: jest.fn(),
}))

jest.mock("expo-router", () => ({
  useLocalSearchParams: jest.fn(),
  router: { back: jest.fn(), push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const mockParams = useLocalSearchParams as jest.Mock
const mockUseDistinctSubjects = useDistinctSubjects as jest.Mock
const mockUseSubjectActions = useSubjectActions as jest.Mock
const save = jest.fn((_input: unknown) => Promise.resolve(true))
const reset = jest.fn((_key: string) => Promise.resolve(true))

const saveButton = (view: RenderResult) =>
  view.getByTestId("toolbar-button-checkmark")

beforeEach(async () => {
  await i18n.changeLanguage("en")
  jest.clearAllMocks()
  resetMarks()
  stackToolbarMock.reset()
  mockUseSubjectActions.mockReturnValue({ save, reset, failed: false })
  mockUseDistinctSubjects.mockReturnValue({
    loaded: true,
    subjects: [customizedEntry(), subjectEntry()],
  })
  mockParams.mockReturnValue({ key: "mat101" })
})

describe("SubjectEditorScreen", () => {
  usePlatform("ios")

  it("titles the sheet and keeps Save off until something changes", async () => {
    const view = await render(<SubjectEditorScreen />)
    expect(stackToolbarMock.screenOptions.title).toBe("Subject")
    expect(saveButton(view)).toBeDisabled()
    expect(view.getByText("Original name: MAT101")).toBeOnTheScreen()
    expect(view.queryByTestId("subject-editor-reset")).toBeNull()
  })

  it("saves a rename, a palette color, an emoji and a note", async () => {
    const view = await render(<SubjectEditorScreen />)
    await act(async () => {
      fireEvent.changeText(
        view.getByTestId("subject-editor-name-input"),
        "Mathématiques",
      )
    })
    await fireEvent.press(view.getByTestId("subject-editor-color-#2E7D32"))
    await fireEvent.press(view.getByTestId("subject-editor-emoji"))
    await fireEvent.press(view.getByTestId("menu-action-📐"))
    await act(async () => {
      fireEvent.changeText(
        view.getByTestId("subject-editor-note-input"),
        "Amphi B",
      )
    })
    expect(saveButton(view)).toBeEnabled()
    await act(async () => {
      fireEvent.press(saveButton(view))
    })
    expect(save).toHaveBeenCalledWith({
      key: "mat101",
      rawTitle: "MAT101",
      customTitle: "Mathématiques",
      customColor: "#2E7D32",
      emoji: "📐",
      note: "Amphi B",
    })
    expect(router.back).toHaveBeenCalled()
  })

  it("offers the feed color first and maps it back to no custom color", async () => {
    mockParams.mockReturnValue({ key: "inf3042_gr2_td_s1" })
    const view = await render(<SubjectEditorScreen />)
    expect(view.getByTestId("subject-editor-color-#E53935")).toBeOnTheScreen()
    await fireEvent.press(view.getByTestId("subject-editor-color-#E53935"))
    await act(async () => {
      fireEvent.press(saveButton(view))
    })
    expect(save).toHaveBeenCalledWith({
      key: "inf3042_gr2_td_s1",
      rawTitle: "INF3042_GR2_TD_S1",
      customColor: undefined,
    })
  })

  it("restores the original name and clears the emoji", async () => {
    mockParams.mockReturnValue({ key: "inf3042_gr2_td_s1" })
    const view = await render(<SubjectEditorScreen />)
    expect(view.getByTestId("subject-editor-name-input")).toHaveProp(
      "value",
      "Algorithmique",
    )
    await fireEvent.press(view.getByTestId("subject-editor-use-original"))
    expect(view.getByTestId("subject-editor-name-input")).toHaveProp(
      "value",
      "",
    )
    expect(view.queryByTestId("subject-editor-use-original")).toBeNull()
    await fireEvent.press(view.getByTestId("subject-editor-emoji"))
    await fireEvent.press(view.getByTestId("menu-action-none"))
    await act(async () => {
      fireEvent.press(saveButton(view))
    })
    expect(save).toHaveBeenCalledWith({
      key: "inf3042_gr2_td_s1",
      rawTitle: "INF3042_GR2_TD_S1",
      customTitle: "",
      emoji: "",
    })
  })

  it("resets a customized subject after confirming", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
    mockParams.mockReturnValue({ key: "inf3042_gr2_td_s1" })
    const view = await render(<SubjectEditorScreen />)
    await fireEvent.press(view.getByTestId("subject-editor-reset"))
    const [title, message, buttons] = alert.mock.lastCall ?? []
    expect(title).toBe("Reset this subject?")
    expect(message).toContain("INF3042_GR2_TD_S1")
    await act(async () => buttons?.[1]?.onPress?.())
    expect(reset).toHaveBeenCalledWith("inf3042_gr2_td_s1")
    expect(router.back).toHaveBeenCalled()
    alert.mockRestore()
  })

  it("stays open and shows the error when a write fails", async () => {
    save.mockResolvedValueOnce(false)
    mockUseSubjectActions.mockReturnValue({ save, reset, failed: true })
    const view = await render(<SubjectEditorScreen />)
    expect(view.getByTestId("subject-editor-error")).toBeOnTheScreen()
    await act(async () => {
      fireEvent.changeText(view.getByTestId("subject-editor-name-input"), "M")
    })
    await act(async () => {
      fireEvent.press(saveButton(view))
    })
    expect(router.back).not.toHaveBeenCalled()
  })

  it("selects a lower-case feed color in the palette and keeps it as no custom color", async () => {
    mockUseDistinctSubjects.mockReturnValue({
      loaded: true,
      subjects: [subjectEntry({ feedColor: "#2e7d32", color: "#2e7d32" })],
    })
    const view = await render(<SubjectEditorScreen />)
    // The palette's green is the feed color: no extra "original" swatch.
    expect(view.queryByTestId("subject-editor-color-#2e7d32")).toBeNull()
    expect(
      view.getByTestId("subject-editor-color-#2E7D32-ring", {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen()
    await act(async () => {
      fireEvent.changeText(view.getByTestId("subject-editor-note-input"), "n")
    })
    await act(async () => {
      fireEvent.press(saveButton(view))
    })
    expect(save).toHaveBeenCalledWith({
      key: "mat101",
      rawTitle: "MAT101",
      note: "n",
    })
  })

  it("keeps what is typed when the subject changes elsewhere, and saves only that", async () => {
    mockParams.mockReturnValue({ key: "inf3042_gr2_td_s1" })
    const view = await render(<SubjectEditorScreen />)
    await act(async () => {
      fireEvent.changeText(
        view.getByTestId("subject-editor-note-input"),
        "Salle 4",
      )
    })
    const updated = customizedEntry()
    updated.override = {
      ...updated.override!,
      customTitle: "Algo avancée",
      note: "Written elsewhere",
      updatedAt: new Date("2026-12-12T08:00:00.000Z"),
    }
    mockUseDistinctSubjects.mockReturnValue({
      loaded: true,
      subjects: [updated],
    })
    await view.rerender(<SubjectEditorScreen />)
    expect(screen.getByTestId("subject-editor-note-input")).toHaveProp(
      "value",
      "Salle 4",
    )
    await act(async () => {
      fireEvent.press(saveButton(view))
    })
    expect(save).toHaveBeenCalledWith({
      key: "inf3042_gr2_td_s1",
      rawTitle: "INF3042_GR2_TD_S1",
      note: "Salle 4",
    })
  })

  it("keeps the form of a course that leaves the calendars", async () => {
    const view = await render(<SubjectEditorScreen />)
    await act(async () => {
      fireEvent.changeText(view.getByTestId("subject-editor-note-input"), "n")
    })
    mockUseDistinctSubjects.mockReturnValue({ loaded: true, subjects: [] })
    await view.rerender(<SubjectEditorScreen />)
    expect(screen.getByTestId("subject-editor-note-input")).toHaveProp(
      "value",
      "n",
    )
  })

  it("shows an error page with a way out when a read fails", async () => {
    mockUseDistinctSubjects.mockReturnValue({
      loaded: false,
      subjects: [],
      error: new Error("read"),
    })
    const view = await render(<SubjectEditorScreen />)
    expect(view.getByTestId("subject-editor-load-error")).toBeOnTheScreen()
    await fireEvent.press(view.getByTestId("subject-editor-error-back"))
    expect(router.back).toHaveBeenCalled()
  })

  it("shows a loading page, then a not-found page with a way out", async () => {
    mockParams.mockReturnValue({ key: ["gone", "extra"] })
    mockUseDistinctSubjects.mockReturnValue({ loaded: false, subjects: [] })
    const view = await render(<SubjectEditorScreen />)
    expect(view.getByTestId("subject-editor-loading")).toBeOnTheScreen()

    mockUseDistinctSubjects.mockReturnValue({ loaded: true, subjects: [] })
    await view.rerender(<SubjectEditorScreen />)
    expect(screen.getByTestId("subject-editor-not-found")).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId("subject-editor-go-back"))
    expect(router.back).toHaveBeenCalled()
  })

  it("updates the live calendar tile preview and saves a subject exam rule", async () => {
    const view = await render(<SubjectEditorScreen />)
    expect(view.getByTestId("subject-editor-preview-title")).toHaveTextContent(
      "MAT101",
    )
    expect(view.queryByTestId("subject-editor-preview-exam-badge")).toBeNull()

    await act(async () => {
      fireEvent.changeText(
        view.getByTestId("subject-editor-name-input"),
        "Analyse",
      )
    })
    await fireEvent.press(view.getByTestId("subject-editor-emoji"))
    await fireEvent.press(view.getByTestId("menu-action-📐"))
    expect(view.getByTestId("subject-editor-preview-title")).toHaveTextContent(
      "📐 Analyse",
    )

    await fireEvent.press(view.getByTestId("subject-editor-exam-rule"))
    await fireEvent.press(view.getByTestId("menu-action-forced"))
    expect(
      view.getByTestId("subject-editor-preview-exam-badge"),
    ).toBeOnTheScreen()

    await act(async () => {
      fireEvent.press(saveButton(view))
    })
    expect(getExams().forcedSubjects).toEqual(["mat101"])
    expect(router.back).toHaveBeenCalled()
  })

  it("gives the emoji and exam menu rows the section's width on iOS", async () => {
    const view = await render(<SubjectEditorScreen />)
    for (const menu of [
      "subject-editor-emoji-menu",
      "subject-editor-exam-menu",
    ]) {
      // FullWidthMenuView: the trigger spans the slot instead of shrinking
      // the grouped row to its text inside the context menu's host.
      expect(view.getByTestId(`${menu}-slot`)).toBeTruthy()
      expect(
        StyleSheet.flatten(view.getByTestId(`${menu}-trigger`).props.style)
          .width,
      ).toBe("100%")
    }
  })
})

describe("SubjectEditorScreen on Android", () => {
  usePlatform("android")

  it("gives the emoji and exam rows the width of their section", async () => {
    const view = await render(<SubjectEditorScreen />)
    for (const menu of [
      "subject-editor-emoji-menu",
      "subject-editor-exam-menu",
    ]) {
      await fireEvent(view.getByTestId(`${menu}-slot`), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 370.5, height: 56 } },
      })
      expect(
        StyleSheet.flatten(view.getByTestId(`${menu}-trigger`).props.style)
          .width,
      ).toBe(370.5)
    }
  })

  it("changes the emoji and the exam rule from their rows", async () => {
    const view = await render(<SubjectEditorScreen />)
    await fireEvent.press(view.getByTestId("subject-editor-emoji"))
    await fireEvent.press(view.getByTestId("menu-action-📐"))
    expect(view.getByTestId("subject-editor-emoji")).toHaveTextContent(/📐/)
    await fireEvent.press(view.getByTestId("subject-editor-exam-rule"))
    await fireEvent.press(view.getByTestId("menu-action-dismissed"))
    expect(view.getByTestId("subject-editor-exam-rule")).toHaveTextContent(
      /Never/,
    )
  })
})

it("says that the account refused this subject", async () => {
  const record = getSubjectRecordId(subjectEntry().key as SubjectKey)!
  const view = await render(
    inAccount(<SubjectEditorScreen />, {
      state: STATES.itemsRefused,
      refused: [
        {
          kind: "subject",
          record,
          name: "MAT101",
          refused: [{ field: "note", reason: "too_long" }],
        },
      ],
    }),
  )
  expect(await view.findByText(/^Too long to sync/)).toBeOnTheScreen()
})
