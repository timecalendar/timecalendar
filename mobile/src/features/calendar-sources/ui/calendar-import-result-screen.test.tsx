import "@/i18n"

import { act, fireEvent, render } from "@testing-library/react-native"
import { router } from "expo-router"
import { BackHandler } from "react-native"

import CalendarImportResultScreen from "./calendar-import-result-screen"
import { useCalendarImportResult } from "./use-calendar-import-result"

jest.mock("expo-router", () => ({ router: { dismissTo: jest.fn() } }))
jest.mock("./use-calendar-import-result", () => ({
  useCalendarImportResult: jest.fn(),
}))

const mockController = useCalendarImportResult as jest.Mock
const mockDismissTo = router.dismissTo as jest.Mock

beforeEach(() => jest.clearAllMocks())

describe("CalendarImportResultScreen", () => {
  it("announces loading without exposing an action", async () => {
    mockController.mockReturnValue({ phase: "loading", retry: jest.fn() })
    const { getByTestId, queryByRole } = await render(
      <CalendarImportResultScreen />,
    )
    expect(getByTestId("calendar-import-result-loading")).toBeTruthy()
    expect(queryByRole("button")).toBeNull()
  })

  it("offers sync-only retry and Continue on failure", async () => {
    const retry = jest.fn()
    mockController.mockReturnValue({ phase: "failed", retry })
    const { getByTestId } = await render(<CalendarImportResultScreen />)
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
})
