import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import { useLocalSearchParams, useRouter } from "expo-router"

import { isDevVariant } from "@/config/variant"
import { addCalendarFromToken } from "@/features/calendar-sources/data"
import { useSyncCalendars } from "@/features/calendar/data"
import { recordUnknownError } from "@/firebase"
import { useLeaveToHome } from "@/hooks/use-leave-to-home"

import { DevImportScreen } from "./dev-import-screen"

// Presentational dev-import screen (70% floor) — the ADR 030 security-boundary
// proof. Renders through the real theme + i18n trees. The import seam, the sync
// seam, the variant gate, the router, and @/firebase are mocked so both branches
// are provable without a real DB/network:
//  - DEV branch: addCalendarFromToken(token) → sync() → back to the calendar
//    (dismissTo when pushed in-app, replace on a cold deep link)
//  - PRODUCTION branch: NO import call, inert "not available" state (the boundary)
//  - failure: reject → recordUnknownError + accessible error state

jest.mock("@/config/variant", () => ({ isDevVariant: jest.fn() }))
jest.mock("@/features/calendar-sources/data", () => ({
  addCalendarFromToken: jest.fn(),
}))
jest.mock("@/features/calendar/data", () => ({
  useSyncCalendars: jest.fn(),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
const mockScreenOptions = jest.fn()
jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: { options: object }) => {
      mockScreenOptions(options)
      return null
    },
  },
  useLocalSearchParams: jest.fn(),
  useRouter: jest.fn(),
}))

jest.mock("@/hooks/use-leave-to-home", () => ({ useLeaveToHome: jest.fn() }))

const mockIsDevVariant = isDevVariant as jest.Mock
const mockUseLeaveToHome = useLeaveToHome as jest.Mock
const mockAddCalendarFromToken = addCalendarFromToken as jest.Mock
const mockUseSyncCalendars = useSyncCalendars as jest.Mock
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockUseRouter = useRouter as jest.Mock
const mockRecordUnknownError = recordUnknownError as jest.Mock

const mockSync = jest.fn<Promise<void>, []>(() => Promise.resolve())
const mockReplace = jest.fn()
const mockDismissTo = jest.fn()
const mockCanDismiss = jest.fn(() => false)
const mockBack = jest.fn()
const mockCanGoBack = jest.fn(() => true)

function renderScreen() {
  return render(<DevImportScreen />)
}

beforeEach(() => {
  jest.clearAllMocks()
  mockAddCalendarFromToken.mockResolvedValue(undefined)
  mockSync.mockResolvedValue(undefined)
  mockUseSyncCalendars.mockReturnValue({ sync: mockSync })
  mockCanDismiss.mockReturnValue(false)
  mockUseRouter.mockReturnValue({
    replace: mockReplace,
    dismissTo: mockDismissTo,
    canDismiss: mockCanDismiss,
    back: mockBack,
    canGoBack: mockCanGoBack,
  })
  mockUseLocalSearchParams.mockReturnValue({ token: "e2e-smoke-calendar" })
})

describe("DevImportScreen", () => {
  it("shows a header with a way back and a native loading state", async () => {
    mockIsDevVariant.mockReturnValue(true)
    mockSync.mockReturnValueOnce(new Promise(() => {}))
    const view = await renderScreen()
    expect(mockScreenOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        headerShown: true,
        title: "Import a calendar",
      }),
    )
    expect(view.getByTestId("dev-import-content-lane")).toBeOnTheScreen()
    expect(view.getByTestId("dev-import-loading")).toBeOnTheScreen()
  })

  it("dev variant: imports the token, syncs, and routes to the calendar", async () => {
    mockIsDevVariant.mockReturnValue(true)

    await renderScreen()

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/calendar"))
    expect(mockDismissTo).not.toHaveBeenCalled()
    expect(mockAddCalendarFromToken).toHaveBeenCalledWith("e2e-smoke-calendar")
    expect(mockSync).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
  })

  it("dev variant: pushed in-app, dismisses back to the existing calendar tab", async () => {
    mockIsDevVariant.mockReturnValue(true)
    mockCanDismiss.mockReturnValue(true)

    await renderScreen()

    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith("/calendar"))
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("finishes the mounted import when the sync callback changes during its rerender", async () => {
    mockIsDevVariant.mockReturnValue(true)
    let finishSync: () => void = () => undefined
    const firstSync = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finishSync = resolve
        }),
    )
    const nextSync = jest.fn(() => Promise.resolve())
    mockUseSyncCalendars
      .mockReturnValueOnce({ sync: firstSync })
      .mockReturnValue({ sync: nextSync })

    const view = await renderScreen()
    await waitFor(() => expect(firstSync).toHaveBeenCalledTimes(1))

    await view.rerender(<DevImportScreen />)
    await act(async () => finishSync())

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/calendar"))
    expect(nextSync).not.toHaveBeenCalled()
  })

  it("does not navigate when the screen unmounts before the import settles", async () => {
    mockIsDevVariant.mockReturnValue(true)
    let finishSync: () => void = () => undefined
    mockSync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishSync = resolve
        }),
    )

    const view = await renderScreen()
    await waitFor(() => expect(mockSync).toHaveBeenCalledTimes(1))

    await view.unmount()
    await act(async () => finishSync())

    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockDismissTo).not.toHaveBeenCalled()
  })

  it("production variant: performs NO import and leaves for Home instead of dead-ending (security boundary, G3-Mo2)", async () => {
    mockIsDevVariant.mockReturnValue(false)

    const view = await renderScreen()

    expect(mockUseLeaveToHome).toHaveBeenCalled()
    expect(view.queryByTestId("dev-import-content")).toBeNull()
    // The security boundary: the action is inert regardless of the token param.
    expect(mockAddCalendarFromToken).not.toHaveBeenCalled()
    expect(mockSync).not.toHaveBeenCalled()
    expect(mockUseSyncCalendars).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("dev variant: a failed import records the error and surfaces an accessible failure", async () => {
    mockIsDevVariant.mockReturnValue(true)
    mockAddCalendarFromToken.mockRejectedValueOnce(new Error("resolve boom"))

    await renderScreen()

    await waitFor(() =>
      expect(screen.getByTestId("dev-import-error")).toBeTruthy(),
    )
    expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError).toHaveBeenCalledWith(
      expect.any(Error),
      "dev-import",
    )
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("dev variant: a failed import offers Go back, or Home on a cold start", async () => {
    mockIsDevVariant.mockReturnValue(true)
    mockAddCalendarFromToken.mockRejectedValue(new Error("resolve boom"))

    const view = await renderScreen()
    await fireEvent.press(await view.findByTestId("dev-import-go-back"))
    expect(mockBack).toHaveBeenCalledTimes(1)

    mockCanGoBack.mockReturnValueOnce(false)
    await fireEvent.press(view.getByTestId("dev-import-go-back"))
    expect(mockReplace).toHaveBeenCalledWith("/")
  })
})
