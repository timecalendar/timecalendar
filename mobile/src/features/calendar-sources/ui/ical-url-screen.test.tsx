import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import * as Clipboard from "expo-clipboard"
import { router, Stack } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { StyleSheet } from "react-native"

import { ApiError } from "@/api/mutator"
import { haptics } from "@/design"
import {
  type AddOutcome,
  type FailedImport,
  useAddCalendar,
} from "@/features/calendar-sources/data"
import type { ImportJourneyState } from "@/features/onboarding"
import { recordUnknownError } from "@/firebase"
import { resolveResponsiveLayout } from "@/theme"

import IcalUrlScreen from "./ical-url-screen"

// Presentational (70% floor): renders through the real theme + i18n trees. Mocks
// the shared durable persist seam (useAddCalendar — its own success/failure is
// proven in data/user-calendars/add-calendar.test.ts against the customFetch
// mutator) and the @/firebase recordError. Asserts: the happy path (valid URL →
// addCalendarFromUrl resolves → dismiss), the paste of the clipboard, a link that
// gives no calendar (the repair step opens), and the persist-failure path (recordError with the ical-import
// context + an accessible inline error + Retry).

const mockStackScreen = Stack.Screen as unknown as jest.Mock
afterEach(() => jest.restoreAllMocks())
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").useEffect(effect, [effect])
  },
  router: {
    back: jest.fn(),
    push: jest.fn(),
    canDismiss: jest.fn(() => true),
    dismissAll: jest.fn(),
    dismissTo: jest.fn(),
    replace: jest.fn(),
  },
  Stack: { Screen: jest.fn(() => null) },
}))
jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })),
}))
jest.mock("expo-clipboard", () => ({ getStringAsync: jest.fn() }))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("@/features/calendar-sources/data", () => ({
  ...jest.requireActual("@/features/calendar-sources/data"),
  useAddCalendar: jest.fn(),
}))
// Institution + programme now come from the ephemeral import draft, NOT from the
// persisted school selection (TIM-391 / design D10) — that read is gone.
let mockImportFields: { name: string; schoolId?: string; schoolName?: string }
let mockGuardState: ImportJourneyState | null = null
let mockMissingSubscriptionId: string | undefined
let mockFailedImport: FailedImport | null
const mockSetFailedImport = jest.fn(
  (next: (last: FailedImport | null) => FailedImport | null) => {
    mockFailedImport = next(mockFailedImport)
  },
)
const mockClearDraft = jest.fn()
const mockImportDraftValue = () => {
  const draft =
    mockImportFields.schoolId === undefined
      ? {
          institution: {
            kind: "unlisted" as const,
            schoolName: mockImportFields.schoolName ?? "",
          },
          calendarName: mockImportFields.name,
        }
      : {
          institution: {
            kind: "listed" as const,
            school: {
              id: mockImportFields.schoolId,
              name: "Listed school",
              code: "LISTED",
              imageUrl: "https://assets.example.com/school.png",
              imageUrlDark: null,
              intranetUrl: null,
              exportGuide: {
                providerSlug: "provider-one",
                requireProgramme: false,
                requireConnect: false,
                catalogueVersion: "v1",
              },
            },
          },
          calendarName: mockImportFields.name,
        }
  const state: ImportJourneyState = mockGuardState ?? {
    phase: "completed",
    draftRevision: 1,
    gateProgress: "programme",
    draft,
    snapshot: {
      locale: "en",
      catalogueVersion: "v1",
      providerSlug: "provider-one",
      providerLabel: "Provider One",
      reason: "exact",
      pages: [{ title: "Export", description: "Export instructions" }],
    },
    visitedThrough: 0,
    manualHandoff: "ical",
  }
  return {
    state,
    draft: state.phase === "empty" ? null : state.draft,
    clearDraft: mockClearDraft,
    missingSubscriptionId: mockMissingSubscriptionId,
    failedImport: mockFailedImport,
    setFailedImport: mockSetFailedImport,
    dispatch: jest.fn(),
  }
}
jest.mock("@/features/onboarding/draft/context", () => ({
  useImportDraft: () => mockImportDraftValue(),
}))

const mockReadClipboard = Clipboard.getStringAsync as jest.Mock
const mockBack = router.back as jest.Mock
const mockCanDismiss = router.canDismiss as jest.Mock
const mockDismissAll = router.dismissAll as jest.Mock
const mockReplace = router.replace as jest.Mock
const mockRecordUnknownError = recordUnknownError as jest.Mock
const mockUseAddCalendar = useAddCalendar as jest.Mock
const EMPTY = "Paste your link first."
const ADDED: AddOutcome = { outcome: "added", calendarId: "srv-id" }
const mockAddCalendarFromUrl = jest.fn<Promise<AddOutcome>, [string, unknown]>()
const mockReset = jest.fn()

let addState: { isPending: boolean; isError: boolean }

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, reject, resolve }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockMissingSubscriptionId = undefined
  mockFailedImport = null
  mockReadClipboard.mockResolvedValue("")
  mockGuardState = null
  addState = { isPending: false, isError: false }
  mockUseAddCalendar.mockImplementation(() => ({
    addCalendarFromUrl: mockAddCalendarFromUrl,
    reset: mockReset,
    ...addState,
  }))
  // A seeded legal test journey may retain the inert empty-field derivation.
  mockImportFields = { name: "", schoolName: "" }
  mockCanDismiss.mockReturnValue(true)
})

describe("IcalUrlScreen", () => {
  it("fails closed through the real guard for an incomplete unlisted journey", async () => {
    mockGuardState = {
      phase: "draft",
      draftRevision: 2,
      gateProgress: "programme",
      draft: {
        institution: { kind: "unlisted", schoolName: "Unlisted school" },
        calendarName: "",
      },
    }
    const view = await render(<IcalUrlScreen />)

    expect(view.toJSON()).toBeNull()
    expect(mockReplace).toHaveBeenCalledWith(
      "/onboarding/export-guide/providers",
    )
    expect(mockAddCalendarFromUrl).not.toHaveBeenCalled()
  })

  it("keeps import fields and states in a measured readable tablet lane", async () => {
    const { getByTestId } = await render(<IcalUrlScreen />)
    const owner = getByTestId("ical-url-keyboard-layout")

    await act(() =>
      fireEvent(owner, "layout", {
        nativeEvent: { layout: { width: 1024, height: 0, x: 0, y: 0 } },
      }),
    )

    const content = getByTestId("ical-url-keyboard-layout-content")
    const actions = getByTestId("ical-url-keyboard-layout-actions")
    const submit = getByTestId("ical-url-submit")
    const layout = resolveResponsiveLayout(1024, "readable")
    expect(
      StyleSheet.flatten(content.props.contentContainerStyle),
    ).toMatchObject({
      maxWidth: layout.contentWidth + 2 * layout.gutter,
      paddingHorizontal: layout.gutter,
    })
    // Top-aligned grouped form, inset under the transparent bar.
    expect(
      StyleSheet.flatten(content.props.contentContainerStyle),
    ).not.toHaveProperty("justifyContent")
    expect(content.props.contentInsetAdjustmentBehavior).toBe("automatic")
    expect(getByTestId("ical-url-cell")).toContainElement(
      getByTestId("ical-url-input"),
    )
    expect(getByTestId("ical-url-input").props).toMatchObject({
      returnKeyType: "go",
      enablesReturnKeyAutomatically: true,
    })
    expect(content.props.keyboardShouldPersistTaps).toBe("handled")
    expect(actions).toContainElement(submit)
    expect(content).not.toContainElement(submit)
  })

  it("renders the localized title, field label, and submit (not raw keys)", async () => {
    const { getByText } = await render(<IcalUrlScreen />)

    expect(getByText("Calendar URL")).toBeTruthy()
    // The student comes with the link in the clipboard.
    expect(getByText("Paste the link")).toBeTruthy()
  })

  it("imports a valid URL: persists the durable row, dismisses", async () => {
    mockAddCalendarFromUrl.mockResolvedValue(ADDED)
    const { getByTestId } = await render(<IcalUrlScreen />)

    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "  https://example.com/cal.ics  ",
      )
    })
    await act(async () => {
      fireEvent.press(getByTestId("ical-url-submit"))
    })

    // No draft ⇒ the direct-route contract: name "" and schoolName "" (which the
    // server's @ValidateIf pair accepts), and no journey to dismiss.
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: "/calendar-import-result",
        params: { calendar: "srv-id" },
      }),
    )
    expect(mockReplace).toHaveBeenCalledTimes(1)
    // Normalized before posting: the same rules the QR route applies (G3-M5).
    expect(mockAddCalendarFromUrl).toHaveBeenCalledWith(
      "https://example.com/cal.ics",
      { name: "", schoolName: "" },
    )
    expect(mockClearDraft).not.toHaveBeenCalled()
    expect(mockReset).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
  })

  it("turns busy in place, holds the swipe back and excludes rapid submit", async () => {
    const successHaptic = jest
      .spyOn(haptics, "success")
      .mockImplementation(() => undefined)
    const pending = deferred<AddOutcome>()
    mockAddCalendarFromUrl.mockReturnValueOnce(pending.promise)
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/cal.ics",
      )
    })
    await act(async () => {
      fireEvent.press(getByTestId("ical-url-submit"))
    })

    // The form stays mounted: no full-screen progress flash.
    expect(getByTestId("ical-url-input").props.editable).toBe(false)
    expect(
      getByTestId("ical-url-submit").props.accessibilityState,
    ).toMatchObject({ busy: true })
    expect(mockStackScreen.mock.lastCall?.[0].options.gestureEnabled).toBe(
      false,
    )
    await act(async () => {
      fireEvent.press(getByTestId("ical-url-submit"))
      fireEvent(getByTestId("ical-url-input"), "submitEditing")
    })
    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(1)

    await act(async () => pending.resolve(ADDED))
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: "/calendar-import-result",
        params: { calendar: "srv-id" },
      }),
    )
    expect(successHaptic).toHaveBeenCalledTimes(1)
  })

  it.each(["resolve", "reject"] as const)(
    "makes a late %s inert after unmount",
    async (settlement) => {
      const pending = deferred<AddOutcome>()
      mockAddCalendarFromUrl.mockReturnValueOnce(pending.promise)
      const { getByTestId, unmount } = await render(<IcalUrlScreen />)
      await act(async () => {
        fireEvent.changeText(
          getByTestId("ical-url-input"),
          "https://example.com/cal.ics",
        )
      })
      await act(async () => {
        fireEvent.press(getByTestId("ical-url-submit"))
      })
      await unmount()
      await act(async () => {
        if (settlement === "resolve") pending.resolve(ADDED)
        else pending.reject(new Error("late"))
      })

      expect(mockReplace).not.toHaveBeenCalled()
      expect(mockRecordUnknownError).not.toHaveBeenCalled()
    },
  )

  it("pastes the link and imports it with one button", async () => {
    mockReadClipboard.mockResolvedValue(" https://example.com/cal.ics\n")
    mockAddCalendarFromUrl.mockResolvedValue(ADDED)
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))

    expect(mockAddCalendarFromUrl).toHaveBeenCalledWith(
      "https://example.com/cal.ics",
      { name: "", schoolName: "" },
    )
    expect(getByTestId("ical-url-input").props.value).toBe(
      "https://example.com/cal.ics",
    )
  })

  it("says that nothing is copied, until the student types", async () => {
    const { getByTestId, getByText } = await render(<IcalUrlScreen />)
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))

    expect(getByText(EMPTY)).toBeTruthy()
    expect(getByTestId("ical-url-input")).toHaveProp("accessibilityHint", EMPTY)
    expect(mockAddCalendarFromUrl).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.changeText(getByTestId("ical-url-input"), "h")
    })
    expect(
      getByTestId("ical-url-input").props.accessibilityHint,
    ).toBeUndefined()
    expect(getByText("Import")).toBeTruthy()
  })

  it("lets the server read what is not a clean link", async () => {
    mockAddCalendarFromUrl.mockResolvedValue(ADDED)
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        " my link: example.com /cal.ics ",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))

    expect(mockAddCalendarFromUrl).toHaveBeenCalledWith(
      "my link: example.com /cal.ics",
      expect.anything(),
    )
  })

  it("opens the repair step for a link that gives no calendar", async () => {
    mockAddCalendarFromUrl.mockRejectedValue(
      new ApiError(422, {
        importFailure: { reason: "ade_page_new", software: "ade_new" },
      }),
    )
    const { getByTestId, queryByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/portal/",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))

    expect(router.push).toHaveBeenCalledWith("/onboarding/repair-link")
    expect(mockFailedImport).toMatchObject({
      url: "https://example.com/portal/",
      firstFailure: "ade_page_new",
      failedBefore: 0,
    })
    expect(queryByTestId("ical-url-error")).toBeNull()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
    expect(getByTestId("ical-url-input").props.value).toBe(
      "https://example.com/portal/",
    )
  })

  it("never sends or keeps a login code", async () => {
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "moodlemobile://https://example.com?qrlogin=invented",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))

    expect(mockAddCalendarFromUrl).not.toHaveBeenCalled()
    expect(router.push).toHaveBeenCalledWith("/onboarding/repair-link")
    expect(mockFailedImport).toMatchObject({ url: "" })
    expect(getByTestId("ical-url-input").props.value).toBe("")
  })

  it("keeps one Import action for checkpoint retry alongside the error and Report", async () => {
    const errorHaptic = jest
      .spyOn(haptics, "error")
      .mockImplementation(() => undefined)
    mockAddCalendarFromUrl.mockRejectedValue(new Error("boom"))
    addState = { isPending: false, isError: true }
    const { getByTestId, getByText } = await render(<IcalUrlScreen />)

    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/cal.ics",
      )
    })
    await act(async () => {
      fireEvent.press(getByTestId("ical-url-submit"))
    })

    await waitFor(() =>
      expect(mockRecordUnknownError).toHaveBeenCalledWith(
        expect.any(Error),
        "calendar-sources/ical-import",
      ),
    )
    expect(
      getByText(
        "The import could not be completed. Try importing again. If the problem persists, you can report it.",
      ),
    ).toBeTruthy()
    expect(errorHaptic).toHaveBeenCalledTimes(1)
    // The notice is inline above the field, not in the sticky action tray.
    expect(getByTestId("ical-url-keyboard-layout-content")).toContainElement(
      getByTestId("ical-url-error"),
    )
    expect(
      getByTestId("ical-url-keyboard-layout-actions"),
    ).not.toContainElement(getByTestId("ical-url-error"))
    expect(screen.queryByTestId("ical-url-retry")).toBeNull()
    expect(getByTestId("ical-url-submit")).toBeEnabled()
    expect(getByTestId("ical-url-report")).toBeTruthy()
    expect(getByTestId("ical-url-check-status")).toBeTruthy()
    expect(mockDismissAll).not.toHaveBeenCalled()
    // A failed import spends nothing: the draft and the typed URL stay so the
    // student can retry or switch to the QR route (design D9).
    expect(mockClearDraft).not.toHaveBeenCalled()
    expect(getByTestId("ical-url-input").props.value).toBe(
      "https://example.com/cal.ics",
    )

    // Retry re-runs the add; this time it resolves and leaves the journey.
    mockAddCalendarFromUrl.mockResolvedValue(ADDED)
    await act(async () => {
      fireEvent.press(getByTestId("ical-url-submit"))
    })
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: "/calendar-import-result",
        params: { calendar: "srv-id" },
      }),
    )
  })

  it("replaces a direct legal route with the result (G3-C7)", async () => {
    mockCanDismiss.mockReturnValue(false)
    mockAddCalendarFromUrl.mockResolvedValue(ADDED)
    const { getByTestId } = await render(<IcalUrlScreen />)

    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/cal.ics",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: "/calendar-import-result",
        params: { calendar: "srv-id" },
      }),
    )
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockDismissAll).not.toHaveBeenCalled()
  })

  it("adds a missing calendar again, and tells the result when it was back", async () => {
    mockMissingSubscriptionId = "sub-1"
    mockAddCalendarFromUrl.mockResolvedValue({ outcome: "availableAgain" })
    const { getByTestId } = await render(<IcalUrlScreen />)
    expect(mockUseAddCalendar).toHaveBeenLastCalledWith("sub-1")

    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/cal.ics",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: "/calendar-import-result",
        params: { outcome: "availableAgain" },
      }),
    )
  })

  it("reports only a recorded failure, with the draft's institution and programme", async () => {
    addState = { isPending: false, isError: true }
    mockAddCalendarFromUrl.mockRejectedValue(new Error("boom"))
    mockImportFields = { name: "L3 Informatique", schoolId: "school-1" }
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "  https://example.com/cal.ics  ",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))
    await waitFor(() => expect(getByTestId("ical-url-report")).toBeTruthy())
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/never-failed.ics",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-report")))
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/feedback",
      params: {
        calendarUrl: "https://example.com/cal.ics",
        schoolId: "school-1",
        calendarName: "L3 Informatique",
      },
    })
  })

  it("omits calendarName when the programme step was skipped", async () => {
    addState = { isPending: false, isError: true }
    mockAddCalendarFromUrl.mockRejectedValue(new Error("boom"))
    mockImportFields = { name: "", schoolName: "École du Coin" }
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/cal.ics",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))
    await waitFor(() => expect(getByTestId("ical-url-report")).toBeTruthy())
    await act(async () => fireEvent.press(getByTestId("ical-url-report")))

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/feedback",
      params: {
        calendarUrl: "https://example.com/cal.ics",
        schoolName: "École du Coin",
      },
    })
  })

  it("omits absent institution and programme context on a draft-less route", async () => {
    addState = { isPending: false, isError: true }
    mockAddCalendarFromUrl.mockRejectedValue(new Error("boom"))
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/cal.ics",
      )
    })
    await act(async () => {
      fireEvent.press(getByTestId("ical-url-submit"))
    })
    await waitFor(() => expect(getByTestId("ical-url-report")).toBeTruthy())
    await act(async () => fireEvent.press(getByTestId("ical-url-report")))

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/feedback",
      params: { calendarUrl: "https://example.com/cal.ics" },
    })
  })

  it("never offers Report or Check status for a local validation error", async () => {
    const { getByTestId, queryByTestId } = await render(<IcalUrlScreen />)
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))
    expect(queryByTestId("ical-url-report")).toBeNull()
    expect(queryByTestId("ical-url-check-status")).toBeNull()
    expect(router.push).not.toHaveBeenCalled()
  })

  it("opens the TimeCalendar status page from a failed iCal import", async () => {
    addState = { isPending: false, isError: true }
    mockAddCalendarFromUrl.mockRejectedValue(new Error("boom"))
    const { getByTestId } = await render(<IcalUrlScreen />)
    await act(async () => {
      fireEvent.changeText(
        getByTestId("ical-url-input"),
        "https://example.com/cal.ics",
      )
    })
    await act(async () => fireEvent.press(getByTestId("ical-url-submit")))
    await waitFor(() =>
      expect(getByTestId("ical-url-check-status")).toBeTruthy(),
    )
    await act(async () => fireEvent.press(getByTestId("ical-url-check-status")))

    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://status.timecalendar.app/",
    )
  })
})
