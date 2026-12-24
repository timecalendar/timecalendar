import { act, fireEvent, render } from "@testing-library/react-native"
import { router, Stack } from "expo-router"
import { BackHandler } from "react-native"

import { haptics } from "@/design"
import i18n from "@/i18n"
import { hasActiveReloadHold } from "@/updates"

import CalendarImportResultScreen from "./calendar-import-result-screen"
import { useCalendarImportResult } from "./use-calendar-import-result"

let mockParams: { outcome?: string; calendar?: string } = {}
jest.mock("expo-router", () => ({
  router: { dismissTo: jest.fn() },
  Stack: { Screen: jest.fn(() => null) },
  useLocalSearchParams: () => mockParams,
}))
jest.mock("./use-calendar-import-result", () => ({
  useCalendarImportResult: jest.fn(),
}))

const mockController = useCalendarImportResult as jest.Mock
const mockDismissTo = router.dismissTo as jest.Mock

const mockStackScreen = Stack.Screen as unknown as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
  mockParams = {}
  jest.spyOn(haptics, "success").mockImplementation(() => undefined)
  jest.spyOn(haptics, "warning").mockImplementation(() => undefined)
})

describe("CalendarImportResultScreen", () => {
  it("announces loading without exposing an action", async () => {
    mockController.mockReturnValue({ phase: "loading", retry: jest.fn() })
    const { getByTestId, queryByRole } = await render(
      <CalendarImportResultScreen />,
    )
    expect(getByTestId("calendar-import-result-loading")).toBeTruthy()
    expect(queryByRole("button")).toBeNull()
    expect(haptics.success).not.toHaveBeenCalled()
    expect(haptics.warning).not.toHaveBeenCalled()
  })

  it("waits for the calendar that was imported", async () => {
    mockParams = { calendar: "imported" }
    mockController.mockReturnValue({ phase: "loading", retry: jest.fn() })
    await render(<CalendarImportResultScreen />)
    expect(mockController).toHaveBeenLastCalledWith("imported")
  })

  it("is a terminal, headerless screen with the swipe back disabled", async () => {
    mockController.mockReturnValue({ phase: "success", retry: jest.fn() })
    await render(<CalendarImportResultScreen />)
    expect(mockStackScreen.mock.lastCall?.[0].options).toEqual({
      headerShown: false,
      gestureEnabled: false,
    })
  })

  it("offers sync-only retry and Continue on failure", async () => {
    const retry = jest.fn()
    mockController.mockReturnValue({ phase: "failed", retry })
    const { getByTestId } = await render(<CalendarImportResultScreen />)
    expect(
      getByTestId("calendar-import-result-warning-symbol", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    expect(haptics.warning).toHaveBeenCalledTimes(1)
    expect(haptics.success).not.toHaveBeenCalled()
    await act(() =>
      fireEvent.press(getByTestId("calendar-import-result-retry")),
    )
    await act(() =>
      fireEvent.press(getByTestId("calendar-import-result-continue")),
    )
    expect(retry).toHaveBeenCalledTimes(1)
    expect(mockDismissTo).toHaveBeenCalledWith("/calendar")
  })

  it("dismisses success to the existing Calendar tab", async () => {
    mockController.mockReturnValue({ phase: "success", retry: jest.fn() })
    const { getByTestId } = await render(<CalendarImportResultScreen />)
    expect(
      getByTestId("calendar-import-result-success-symbol", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    expect(haptics.success).toHaveBeenCalledTimes(1)
    expect(haptics.warning).not.toHaveBeenCalled()
    await act(() =>
      fireEvent.press(getByTestId("calendar-import-result-calendar")),
    )
    expect(mockDismissTo).toHaveBeenCalledTimes(1)
    expect(mockDismissTo).toHaveBeenCalledWith("/calendar")
  })

  it.each(["loading", "failed", "success"] as const)(
    "maps Android Back to the finish action while %s, never back into onboarding (G3-C7)",
    async (phase) => {
      const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = []
      const remove = jest.fn()
      jest
        .spyOn(BackHandler, "addEventListener")
        .mockImplementation((_, handler) => {
          handlers.push(handler)
          return { remove }
        })
      mockController.mockReturnValue({ phase, retry: jest.fn() })
      const view = await render(<CalendarImportResultScreen />)

      expect(handlers).toHaveLength(1)
      let handled: boolean | null | undefined
      await act(() => {
        handled = handlers[0]!({} as never)
      })
      expect(handled).toBe(true)
      expect(mockDismissTo).toHaveBeenCalledWith("/calendar")

      await view.unmount()
      expect(remove).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    [
      "en",
      "success",
      "This calendar is available again. Nothing was replaced.",
    ],
    [
      "fr",
      "failed",
      "Ce calendrier est de nouveau disponible. Rien n’a été remplacé.",
    ],
  ])(
    "in %s, says that the missing calendar is available again (refresh: %s)",
    async (locale, phase, message) => {
      await i18n.changeLanguage(locale)
      mockParams = { outcome: "availableAgain" }
      mockController.mockReturnValue({ phase, retry: jest.fn() })
      const { getByLabelText, queryByTestId } = await render(
        <CalendarImportResultScreen />,
      )
      expect(getByLabelText(message)).toBeTruthy()
      expect(queryByTestId("calendar-import-result-retry")).toBeNull()
      expect(haptics.success).toHaveBeenCalledTimes(1)
      expect(haptics.warning).not.toHaveBeenCalled()
      await act(() => i18n.changeLanguage("en"))
    },
  )

  it("holds silent OTA reloads while mounted and releases on unmount", async () => {
    expect(hasActiveReloadHold()).toBe(false)
    mockController.mockReturnValue({ phase: "success", retry: jest.fn() })
    const view = await render(<CalendarImportResultScreen />)
    expect(hasActiveReloadHold()).toBe(true)

    await view.unmount()
    expect(hasActiveReloadHold()).toBe(false)
  })
})
