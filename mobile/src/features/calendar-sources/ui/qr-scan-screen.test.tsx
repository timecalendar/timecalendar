import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native"
import { router, useIsFocused } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import {
  AppState,
  type AppStateStatus,
  Linking,
  Platform,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native"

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

import QrScanScreen from "./qr-scan-screen"

// Presentational (70% floor): the scan→parse→persist wiring is the load-bearing
// proof (the real camera can't be CI/Maestro-driven). This file mocks expo-camera
// locally (overriding the suite-wide jest/setup-expo-camera) so a test fully
// controls the permission state and the synthetic scan value: CameraView exposes a
// pressable that fires onBarcodeScanned, useCameraPermissions returns a
// controllable permission. We mock the router, the @/firebase seam, and the
// shared durable persist seam (useAddCalendar — its own success/failure is proven
// in data/user-calendars/add-calendar.test.ts) to assert dismissal and the
// recordError observability path; the REAL parser runs.
const cameraState: {
  permission: {
    granted: boolean
    canAskAgain: boolean
    status: string
  } | null
  nextScan: { data: string; type: string }
} = {
  permission: { granted: true, canAskAgain: true, status: "granted" },
  nextScan: { data: "https://example.com/cal.ics", type: "qr" },
}
const mockRequestPermission = jest.fn(() => Promise.resolve(undefined))
const mockGetPermission = jest.fn(() => Promise.resolve(undefined))

jest.mock("expo-camera", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text, View } = require("react-native")

  function CameraView(props: {
    testID?: string
    active?: boolean
    onBarcodeScanned?: (result: { data: string; type: string }) => void
    children?: unknown
    style?: unknown
    accessibilityLabel?: string
    accessibilityHint?: string
    barcodeScannerSettings?: { barcodeTypes: string[] }
    enableTorch?: boolean
  }) {
    const { testID, onBarcodeScanned, children } = props
    return React.createElement(
      View,
      {
        testID,
        active: props.active,
        accessibilityLabel: props.accessibilityLabel,
        accessibilityHint: props.accessibilityHint,
        barcodeScannerSettings: props.barcodeScannerSettings,
        enableTorch: props.enableTorch,
        style: props.style,
      },
      React.createElement(
        Pressable,
        {
          testID: `${testID ?? "camera"}-simulate-scan`,
          accessibilityRole: "button",
          accessibilityLabel: "simulate scan",
          onPress: () => onBarcodeScanned?.(cameraState.nextScan),
        },
        React.createElement(Text, null, "simulate scan"),
      ),
      children,
    )
  }

  function useCameraPermissions() {
    return [cameraState.permission, mockRequestPermission, mockGetPermission]
  }

  return { CameraView, useCameraPermissions }
})

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").useEffect(effect, [effect])
  },
  useIsFocused: jest.fn(() => true),
  router: {
    back: jest.fn(),
    canDismiss: jest.fn(() => true),
    dismissAll: jest.fn(),
    dismissTo: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
  Stack: { Screen: () => null },
}))
jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("@/features/calendar-sources/data", () => ({
  ...jest.requireActual("@/features/calendar-sources/data"),
  useAddCalendar: jest.fn(),
}))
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
const mockDispatch = jest.fn()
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
    manualHandoff: "qr",
  }
  return {
    state,
    draft: state.phase === "empty" ? null : state.draft,
    clearDraft: mockClearDraft,
    missingSubscriptionId: mockMissingSubscriptionId,
    failedImport: mockFailedImport,
    setFailedImport: mockSetFailedImport,
    dispatch: mockDispatch,
  }
}
jest.mock("@/features/onboarding/draft/context", () => ({
  useImportDraft: () => mockImportDraftValue(),
}))

const mockBack = router.back as jest.Mock
const mockCanDismiss = router.canDismiss as jest.Mock
const mockDismissAll = router.dismissAll as jest.Mock
const mockDismissTo = router.dismissTo as jest.Mock
const mockPush = router.push as jest.Mock
const mockReplace = router.replace as jest.Mock
const mockUseIsFocused = useIsFocused as jest.Mock
const mockRecordUnknownError = recordUnknownError as jest.Mock
const mockUseAddCalendar = useAddCalendar as jest.Mock
const ADDED: AddOutcome = { outcome: "added", calendarId: "srv-id" }
const mockAddCalendarFromUrl = jest.fn<Promise<AddOutcome>, [string, unknown]>()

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
  mockGuardState = null
  mockImportFields = { name: "L3 Informatique", schoolId: "univeiffel" }
  mockCanDismiss.mockReturnValue(true)
  mockUseIsFocused.mockReturnValue(true)
  mockAddCalendarFromUrl.mockResolvedValue(ADDED)
  mockUseAddCalendar.mockReturnValue({
    addCalendarFromUrl: mockAddCalendarFromUrl,
    reset: jest.fn(),
    isPending: false,
    isError: false,
  })
  cameraState.permission = {
    granted: true,
    canAskAgain: true,
    status: "granted",
  }
  cameraState.nextScan = { data: "https://example.com/cal.ics", type: "qr" }
})

describe("QrScanScreen", () => {
  it("fails closed through the real guard for an incomplete listed journey", async () => {
    mockGuardState = {
      phase: "draft",
      draftRevision: 2,
      gateProgress: "programme",
      draft: {
        institution: {
          kind: "listed",
          school: {
            id: "listed-school",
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
        calendarName: "",
      },
    }
    const view = await render(<QrScanScreen />)

    expect(view.toJSON()).toBeNull()
    expect(mockReplace).toHaveBeenCalledWith("/onboarding/export-guide/0")
    expect(mockAddCalendarFromUrl).not.toHaveBeenCalled()
  })

  it("announces camera preparation while permission is loading", async () => {
    cameraState.permission = null
    const { getByTestId, getByText } = await render(<QrScanScreen />)

    expect(getByTestId("qr-scan-permission-loading")).toBeTruthy()
    expect(getByText("Preparing the camera…")).toBeTruthy()
  })

  it("shows the explainer and grant control when undetermined", async () => {
    cameraState.permission = {
      granted: false,
      canAskAgain: true,
      status: "undetermined",
    }
    const { getByText, getByTestId } = await render(<QrScanScreen />)

    expect(
      getByText("Point your camera at a calendar QR code to add it."),
    ).toBeTruthy()
    await fireEvent.press(getByTestId("qr-scan-grant"))
    expect(mockRequestPermission).toHaveBeenCalledTimes(1)
  })

  it("shows settings guidance when denied and cannot ask again", async () => {
    cameraState.permission = {
      granted: false,
      canAskAgain: false,
      status: "denied",
    }
    const openSettings = jest
      .spyOn(Linking, "openSettings")
      .mockResolvedValue(undefined)
    const { getByText, getByTestId } = await render(<QrScanScreen />)

    expect(getByText("Camera access is off")).toBeTruthy()
    expect(
      getByText("Allow camera access in Settings to scan a QR code."),
    ).toBeTruthy()
    await fireEvent.press(getByTestId("qr-scan-open-settings"))
    expect(openSettings).toHaveBeenCalledTimes(1)
    openSettings.mockRestore()
  })

  it("renders the QR-only camera when granted", async () => {
    const { getByTestId } = await render(<QrScanScreen />)
    const camera = getByTestId("qr-scan-camera")
    expect(camera.props.accessibilityLabel).toBe("Camera viewfinder")
    expect(camera.props.accessibilityHint).toBe("Point at a QR code to scan it")
    expect(camera.props.barcodeScannerSettings).toEqual({
      barcodeTypes: ["qr"],
    })
  })

  it("keeps the camera full bleed while bounding its tablet overlay", async () => {
    const { getByTestId } = await render(<QrScanScreen />)
    const overlay = getByTestId("qr-overlay-content")

    await act(() =>
      fireEvent(overlay, "layout", {
        nativeEvent: { layout: { width: 1024, height: 0, x: 0, y: 0 } },
      }),
    )

    const content = overlay.children[0] as unknown as {
      props: { style: StyleProp<ViewStyle> }
    }
    const layout = resolveResponsiveLayout(1024, "readable")
    expect(StyleSheet.flatten(content.props.style)).toMatchObject({
      maxWidth: layout.contentWidth + 2 * layout.gutter,
      paddingHorizontal: layout.gutter,
    })
    expect(
      StyleSheet.flatten(getByTestId("qr-scan-camera").props.style),
    ).toEqual({ flex: 1 })
  })

  describe("camera permission and lifecycle (G3-M3 / G3-M4)", () => {
    function captureAppState() {
      const listeners: ((state: AppStateStatus) => void)[] = []
      jest
        .spyOn(AppState, "addEventListener")
        .mockImplementation((_, listener) => {
          listeners.push(listener as (state: AppStateStatus) => void)
          return { remove: jest.fn() } as never
        })
      return (state: AppStateStatus) =>
        act(() => {
          for (const listener of listeners) listener(state)
        })
    }

    afterEach(() => jest.restoreAllMocks())

    it("re-reads the permission on focus and on every return to the foreground", async () => {
      const emit = captureAppState()
      cameraState.permission = {
        granted: false,
        canAskAgain: false,
        status: "denied",
      }
      const view = await render(<QrScanScreen />)
      expect(mockGetPermission).toHaveBeenCalledTimes(1)

      await emit("background")
      expect(mockGetPermission).toHaveBeenCalledTimes(1)
      // Back from Settings with the camera now allowed.
      cameraState.permission = {
        granted: true,
        canAskAgain: true,
        status: "granted",
      }
      await emit("active")
      expect(mockGetPermission).toHaveBeenCalledTimes(2)
      await view.rerender(<QrScanScreen />)
      expect(view.getByTestId("qr-scan-camera")).toBeTruthy()
    })

    it("swallows a failed permission re-read", async () => {
      mockGetPermission.mockRejectedValueOnce(new Error("native"))
      const view = await render(<QrScanScreen />)
      await act(async () => undefined)
      expect(view.getByTestId("qr-scan-camera")).toBeTruthy()
    })

    it("pauses the camera and drops scans while backgrounded or unfocused", async () => {
      const emit = captureAppState()
      const view = await render(<QrScanScreen />)
      expect(view.getByTestId("qr-scan-camera").props.active).toBe(true)

      await emit("background")
      expect(view.getByTestId("qr-scan-camera").props.active).toBe(false)
      await act(async () => {
        fireEvent.press(view.getByTestId("qr-scan-camera-simulate-scan"))
      })
      expect(mockAddCalendarFromUrl).not.toHaveBeenCalled()

      await emit("active")
      expect(view.getByTestId("qr-scan-camera").props.active).toBe(true)
      mockUseIsFocused.mockReturnValue(false)
      await view.rerender(<QrScanScreen />)
      expect(view.getByTestId("qr-scan-camera").props.active).toBe(false)
    })

    it("draws the overlay beside the camera, never inside it", async () => {
      const view = await render(<QrScanScreen />)
      const camera = view.getByTestId("qr-scan-camera")
      expect(within(camera).queryByTestId("qr-overlay-content")).toBeNull()
      expect(view.getByTestId("qr-overlay-content")).toBeTruthy()
    })

    it("requests the permission once despite a double tap", async () => {
      cameraState.permission = {
        granted: false,
        canAskAgain: true,
        status: "undetermined",
      }
      const pending = deferred<undefined>()
      mockRequestPermission.mockReturnValueOnce(pending.promise)
      const view = await render(<QrScanScreen />)
      const grant = view.getByTestId("qr-scan-grant")
      await fireEvent.press(grant)
      await fireEvent.press(grant)
      expect(mockRequestPermission).toHaveBeenCalledTimes(1)
      expect(view.getByTestId("qr-scan-grant")).toBeDisabled()
      await act(async () => pending.reject(new Error("denied")))
      expect(view.getByTestId("qr-scan-grant")).toBeEnabled()
    })

    it("tolerates Settings failing to open", async () => {
      cameraState.permission = {
        granted: false,
        canAskAgain: false,
        status: "denied",
      }
      const openSettings = jest
        .spyOn(Linking, "openSettings")
        .mockRejectedValue(new Error("no settings"))
      const view = await render(<QrScanScreen />)
      await fireEvent.press(view.getByTestId("qr-scan-open-settings"))
      await act(async () => undefined)
      expect(openSettings).toHaveBeenCalledTimes(1)
      expect(view.getByTestId("qr-scan-open-settings")).toBeEnabled()
    })
  })

  it("persists a scanned URL through the durable seam and dismisses", async () => {
    cameraState.nextScan = { data: "webcal://example.com/cal.ics", type: "qr" }
    const { getByTestId, queryByTestId } = await render(<QrScanScreen />)

    await act(async () => {
      fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    })

    // The pure parser normalizes webcal:// → https:// before the persist seam,
    // and the journey's institution/programme ride along (TIM-391).
    expect(mockAddCalendarFromUrl).toHaveBeenCalledWith(
      "https://example.com/cal.ics",
      { name: "L3 Informatique", schoolId: "univeiffel" },
    )
    // Durable identity hands off to the root result, REPLACING the journey so
    // Back can never return to this scanner (G3-C7). The onboarding provider
    // clears the draft when that unmounts it.
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1))
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/calendar-import-result",
      params: { calendar: "srv-id" },
    })
    expect(queryByTestId("qr-scan-camera")).toBeNull()
    expect(mockClearDraft).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledTimes(1)
  })

  it("preserves the inert empty-field derivation in a seeded development journey", async () => {
    // The explicit development seed may exercise the existing empty-field seam.
    mockImportFields = { name: "", schoolName: "" }
    mockCanDismiss.mockReturnValue(false)
    const { getByTestId } = await render(<QrScanScreen />)

    await act(async () => {
      fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    })

    expect(mockAddCalendarFromUrl).toHaveBeenCalledWith(
      "https://example.com/cal.ics",
      { name: "", schoolName: "" },
    )
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1))
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/calendar-import-result",
      params: { calendar: "srv-id" },
    })
  })

  it("toggles the torch from the glass control with a selection haptic", async () => {
    const selection = jest.spyOn(haptics, "selection")
    const { getByTestId } = await render(<QrScanScreen />)
    const torch = () => getByTestId("qr-scan-torch")

    expect(getByTestId("qr-scan-camera").props.enableTorch).toBe(false)
    expect(torch().props.accessibilityLabel).toBe("Turn on flashlight")
    expect(torch().props.accessibilityState).toMatchObject({ checked: false })
    await fireEvent.press(torch())
    expect(selection).toHaveBeenCalledTimes(1)
    expect(getByTestId("qr-scan-camera").props.enableTorch).toBe(true)
    expect(torch().props.accessibilityLabel).toBe("Turn off flashlight")
    expect(torch().props.accessibilityState).toMatchObject({ checked: true })
    selection.mockRestore()
  })

  it("dims the feed around the viewfinder with an instruction caption", async () => {
    const { getByTestId, getByText } = await render(<QrScanScreen />)
    expect(
      getByTestId("qr-scan-scrim", { includeHiddenElements: true }),
    ).toBeTruthy()
    expect(getByText("Center the QR code in the frame")).toBeTruthy()
  })

  it("floats an auto-dismissing warning pill for a non-calendar QR", async () => {
    jest.useFakeTimers()
    const warning = jest.spyOn(haptics, "warning")
    cameraState.nextScan = { data: "BEGIN:VCARD", type: "qr" }
    const { getByTestId, queryByTestId } = await render(<QrScanScreen />)

    await act(async () => {
      fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    })
    expect(getByTestId("qr-scan-invalid-payload")).toBeTruthy()
    expect(warning).toHaveBeenCalledTimes(1)

    // The camera reads the same bad code again while the pill is up: no
    // second buzz.
    await act(async () => {
      fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    })
    expect(warning).toHaveBeenCalledTimes(1)

    await act(async () => {
      jest.advanceTimersByTime(4000)
    })
    expect(queryByTestId("qr-scan-invalid-payload")).toBeNull()

    await act(async () => {
      fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    })
    expect(getByTestId("qr-scan-invalid-payload")).toBeTruthy()
    expect(warning).toHaveBeenCalledTimes(2)
    warning.mockRestore()
    jest.useRealTimers()
  })

  it("shows a recoverable message for a non-calendar QR without recording", async () => {
    cameraState.nextScan = { data: "BEGIN:VCARD", type: "qr" }
    const { getByTestId, getByText, queryByTestId } = await render(
      <QrScanScreen />,
    )

    await act(async () => {
      fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    })

    expect(
      getByText("That isn't a calendar QR code. Try another one."),
    ).toBeTruthy()
    expect(mockAddCalendarFromUrl).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockDismissAll).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).not.toHaveBeenCalled()

    cameraState.nextScan = { data: "https://other.example/new.ics", type: "qr" }
    await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    expect(queryByTestId("qr-scan-camera")).toBeNull()
    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
  })

  it("opens the repair step for a code that gives no calendar, once", async () => {
    mockAddCalendarFromUrl.mockRejectedValue(
      new ApiError(422, { importFailure: { reason: "celcat_page" } }),
    )
    const { getByTestId } = await render(<QrScanScreen />)
    const scan = () =>
      act(async () => {
        fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
      })
    await scan()
    // The camera still sees the code while the next screen slides in.
    await scan()

    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith("/onboarding/repair-link")
    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(1)
    expect(mockFailedImport).toMatchObject({
      url: "https://example.com/cal.ics",
      firstFailure: "celcat_page",
    })
    expect(mockRecordUnknownError).not.toHaveBeenCalled()
  })

  it("keeps a failed valid scan locked, preserves its fields, and records the invocation once", async () => {
    const firstAttempt = deferred<AddOutcome>()
    mockAddCalendarFromUrl.mockReturnValueOnce(firstAttempt.promise)
    const { getByTestId, getByText, queryByTestId, queryByText } = await render(
      <QrScanScreen />,
    )

    await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    cameraState.nextScan = {
      data: "https://other.example/second.ics",
      type: "qr",
    }
    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(1)
    expect(queryByTestId("qr-scan-camera")).toBeNull()
    expect(getByText("Adding your calendar…")).toBeTruthy()

    await act(async () => firstAttempt.reject(new Error("backend unavailable")))

    await waitFor(() =>
      expect(mockRecordUnknownError).toHaveBeenCalledWith(
        expect.any(Error),
        "calendar-sources/qr-scan",
      ),
    )
    expect(
      getByText(
        "The import could not be completed. Try again or choose another import method.",
      ),
    ).toBeTruthy()
    expect(getByTestId("qr-scan-retry")).toBeTruthy()
    expect(queryByTestId("qr-scan-camera")).toBeNull()
    expect(getByText("Unable to import this calendar")).toBeTruthy()
    expect(getByTestId("qr-scan-change-method")).toBeTruthy()
    expect(getByTestId("qr-scan-report")).toBeTruthy()
    expect(getByTestId("qr-scan-check-status")).toBeTruthy()
    expect(queryByTestId("qr-scan-another")).toBeNull()
    expect(queryByTestId("qr-scan-manual-url")).toBeNull()
    for (const testID of ["qr-scan-retry", "qr-scan-change-method"]) {
      const control = getByTestId(testID)
      expect(control.props.accessibilityRole).toBe("button")
      expect(control).not.toBeDisabled()
      expect(control).toHaveStyle({
        minHeight: Platform.OS === "ios" ? 44 : 48,
      })
    }
    expect(queryByText("https://example.com/cal.ics")).toBeNull()
    expect(queryByText("L3 Informatique")).toBeNull()
    expect(queryByText("univeiffel")).toBeNull()

    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
    expect(mockClearDraft).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockDismissAll).not.toHaveBeenCalled()
  })

  it("retries the captured normalized URL and fields once despite rapid retry and camera input", async () => {
    const retryAttempt = deferred<AddOutcome>()
    mockAddCalendarFromUrl
      .mockRejectedValueOnce(new Error("initial failure"))
      .mockReturnValueOnce(retryAttempt.promise)
    cameraState.nextScan = { data: "webcal://example.com/cal.ics", type: "qr" }
    const { getByTestId } = await render(<QrScanScreen />)

    await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    await waitFor(() => expect(getByTestId("qr-scan-retry")).toBeTruthy())

    mockImportFields = { name: "Changed draft", schoolName: "Changed school" }
    cameraState.nextScan = { data: "https://other.example/new.ics", type: "qr" }
    const retryButton = getByTestId("qr-scan-retry")
    await fireEvent.press(retryButton)
    await fireEvent.press(retryButton)
    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(2)
    expect(mockAddCalendarFromUrl).toHaveBeenLastCalledWith(
      "https://example.com/cal.ics",
      { name: "L3 Informatique", schoolId: "univeiffel" },
    )

    await act(async () => retryAttempt.resolve(ADDED))
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1))
    expect(mockClearDraft).not.toHaveBeenCalled()
    expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
  })

  it("records each rejected retry once and keeps recovery available", async () => {
    mockAddCalendarFromUrl
      .mockRejectedValueOnce(new Error("initial failure"))
      .mockRejectedValueOnce(new Error("retry failure"))
    const { getByTestId } = await render(<QrScanScreen />)

    await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    await waitFor(() => expect(getByTestId("qr-scan-retry")).toBeTruthy())
    await fireEvent.press(getByTestId("qr-scan-retry"))

    await waitFor(() => {
      expect(mockRecordUnknownError).toHaveBeenCalledTimes(2)
      expect(getByTestId("qr-scan-retry")).toBeTruthy()
    })
    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(2)
    expect(mockClearDraft).not.toHaveBeenCalled()
  })

  it("returns to the method chooser once while preserving the draft and private attempt", async () => {
    mockAddCalendarFromUrl.mockRejectedValueOnce(
      new Error("backend unavailable"),
    )
    const view = await render(<QrScanScreen />)
    const draftBefore = mockImportDraftValue().state
    await fireEvent.press(view.getByTestId("qr-scan-camera-simulate-scan"))
    await waitFor(() =>
      expect(view.getByTestId("qr-scan-change-method")).toBeTruthy(),
    )
    const changeMethod = view.getByTestId("qr-scan-change-method")
    await fireEvent.press(changeMethod)
    await fireEvent.press(changeMethod)
    expect(mockDismissTo).toHaveBeenCalledTimes(1)
    expect(mockDismissTo).toHaveBeenCalledWith("/onboarding/import")
    expect(mockImportDraftValue().state).toEqual(draftBefore)
    expect(mockDispatch).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockClearDraft).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockDismissAll).not.toHaveBeenCalled()
    expect(view.queryByText("https://example.com/cal.ics")).toBeNull()
    expect(mockAddCalendarFromUrl).toHaveBeenCalledTimes(1)
  })

  it("starts a fresh scanner when returning from the method chooser", async () => {
    mockAddCalendarFromUrl
      .mockRejectedValueOnce(new Error("initial failure"))
      .mockResolvedValueOnce(ADDED)
    const first = await render(<QrScanScreen />)
    await fireEvent.press(first.getByTestId("qr-scan-camera-simulate-scan"))
    await waitFor(() =>
      expect(first.getByTestId("qr-scan-change-method")).toBeTruthy(),
    )
    await fireEvent.press(first.getByTestId("qr-scan-change-method"))
    await first.unmount()
    const next = await render(<QrScanScreen />)
    expect(next.queryByTestId("qr-scan-failure")).toBeNull()
    cameraState.nextScan = { data: "https://other.example/new.ics", type: "qr" }
    await fireEvent.press(next.getByTestId("qr-scan-camera-simulate-scan"))
    expect(mockAddCalendarFromUrl).toHaveBeenLastCalledWith(
      "https://other.example/new.ics",
      { name: "L3 Informatique", schoolId: "univeiffel" },
    )
    expect(mockClearDraft).not.toHaveBeenCalled()
  })

  it("reports a failed QR import to /feedback with captured normalized URL and draft context", async () => {
    mockAddCalendarFromUrl.mockRejectedValueOnce(new Error("backend down"))
    cameraState.nextScan = { data: "webcal://example.com/cal.ics", type: "qr" }
    const { getByTestId } = await render(<QrScanScreen />)

    await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    await waitFor(() => expect(getByTestId("qr-scan-report")).toBeTruthy())

    mockImportFields = { name: "Changed", schoolName: "Other school" }
    await fireEvent.press(getByTestId("qr-scan-report"))

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/feedback",
      params: {
        calendarUrl: "https://example.com/cal.ics",
        schoolId: "univeiffel",
        calendarName: "L3 Informatique",
      },
    })
  })

  it("omits empty QR feedback fields for an unlisted school without programme", async () => {
    mockAddCalendarFromUrl.mockRejectedValueOnce(new Error("backend down"))
    mockImportFields = { name: "", schoolName: "École du Coin" }
    const { getByTestId } = await render(<QrScanScreen />)

    await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    await waitFor(() => expect(getByTestId("qr-scan-report")).toBeTruthy())
    await fireEvent.press(getByTestId("qr-scan-report"))

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/feedback",
      params: {
        calendarUrl: "https://example.com/cal.ics",
        schoolName: "École du Coin",
      },
    })
  })

  it("opens the TimeCalendar status page from QR import failure", async () => {
    mockAddCalendarFromUrl.mockRejectedValueOnce(new Error("backend down"))
    const { getByTestId } = await render(<QrScanScreen />)

    await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
    await waitFor(() =>
      expect(getByTestId("qr-scan-check-status")).toBeTruthy(),
    )
    await fireEvent.press(getByTestId("qr-scan-check-status"))

    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://status.timecalendar.app/",
    )
  })

  it.each(["resolve", "reject"] as const)(
    "ignores a late %s after unmount",
    async (settlement) => {
      const attempt = deferred<AddOutcome>()
      mockAddCalendarFromUrl.mockReturnValueOnce(attempt.promise)
      const consoleError = jest.spyOn(console, "error").mockImplementation()
      try {
        const { getByTestId, unmount } = await render(<QrScanScreen />)

        await fireEvent.press(getByTestId("qr-scan-camera-simulate-scan"))
        await unmount()
        await act(async () => {
          if (settlement === "resolve") attempt.resolve(ADDED)
          else attempt.reject(new Error("late failure"))
        })

        expect(mockClearDraft).not.toHaveBeenCalled()
        expect(mockBack).not.toHaveBeenCalled()
        expect(mockDismissAll).not.toHaveBeenCalled()
        expect(mockRecordUnknownError).not.toHaveBeenCalled()
        expect(consoleError).not.toHaveBeenCalled()
      } finally {
        consoleError.mockRestore()
      }
    },
  )
})
