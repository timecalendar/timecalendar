import { act, fireEvent, render } from "@testing-library/react-native"
import type { ImportFailure } from "@timecalendar/client-core/import-recovery"
import * as Clipboard from "expo-clipboard"
import { router } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { useSyncExternalStore } from "react"
import { AccessibilityInfo, Share } from "react-native"

import { ApiError } from "@/api/mutator"
import {
  type AddOutcome,
  type FailedImport,
  nextFailedImport,
  useAddCalendar,
} from "@/features/calendar-sources/data"
import { recordUnknownError } from "@/firebase"

import RepairLinkScreen from "./repair-link-screen"

jest.mock("expo-clipboard", () => ({ getStringAsync: jest.fn() }))
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react").useEffect(effect, [effect])
  },
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
}))
jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })),
  WebBrowserPresentationStyle: { PAGE_SHEET: "pageSheet" },
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("@/features/calendar-sources/data", () => ({
  ...jest.requireActual("@/features/calendar-sources/data"),
  useAddCalendar: jest.fn(),
}))

let mockHandoff: "ical" | "qr"
let mockSchool: string | null
let mockGuide: string
// One value for all the hooks of the screen, like the provider of the journey.
let mockFailed: FailedImport | null
const mockListeners = new Set<() => void>()
function mockSubscribe(listener: () => void) {
  mockListeners.add(listener)
  return () => mockListeners.delete(listener)
}
function useFailedImport() {
  return useSyncExternalStore(mockSubscribe, () => mockFailed)
}
const mockUseFailedImport = useFailedImport
const mockSetFailedImport = (
  next: (last: FailedImport | null) => FailedImport | null,
) => {
  mockFailed = next(mockFailed)
  mockListeners.forEach((listener) => listener())
}
jest.mock("@/features/onboarding/draft/context", () => ({
  useImportDraft: () => {
    const failedImport = mockUseFailedImport()
    const draft = {
      institution: mockSchool
        ? {
            kind: "listed",
            school: { id: "s1", exportGuide: { providerSlug: mockSchool } },
          }
        : { kind: "unlisted", schoolName: "École du Coin" },
      calendarName: "L3",
    }
    return {
      state: {
        phase: "completed",
        draftRevision: 1,
        gateProgress: "programme",
        draft,
        visitedThrough: 0,
        manualHandoff: mockHandoff,
        snapshot: {
          providerSlug: mockGuide,
          pages: [{ title: "x", description: "y" }],
        },
      },
      draft,
      failedImport,
      setFailedImport: mockSetFailedImport,
      dispatch: jest.fn(),
    }
  },
}))

const PAGE = "https://ade.example.fr/direct/index.jsp?data=secret"
const NEW_LINK = "https://ade.example.fr/cal.ics"
const ADDED: AddOutcome = { outcome: "added", calendarId: "srv-id" }
const readClipboard = Clipboard.getStringAsync as jest.Mock
const addCalendarFromUrl = jest.fn<Promise<AddOutcome>, [string, unknown]>()

const failure = (over: Partial<ImportFailure>): ImportFailure => ({
  reason: "unknown",
  software: null,
  linkPage: null,
  ...over,
})
const ADE_PAGE = failure({
  reason: "ade_page_new",
  software: "ade_new",
  linkPage: "https://ade.example.fr/portal/",
})
const refused = (importFailure: ImportFailure) =>
  new ApiError(422, { importFailure })

const open = (first: ImportFailure, url = PAGE) => {
  mockFailed = nextFailedImport(null, url, first)
  return render(<RepairLinkScreen />)
}
type View = Awaited<ReturnType<typeof open>>
const press = (view: View, testID: string) =>
  act(async () => fireEvent.press(view.getByTestId(testID)))

beforeEach(() => {
  jest.clearAllMocks()
  mockHandoff = "ical"
  mockSchool = null
  mockGuide = "generic"
  readClipboard.mockResolvedValue("")
  ;(useAddCalendar as jest.Mock).mockReturnValue({ addCalendarFromUrl })
})

describe("RepairLinkScreen", () => {
  it("says what was pasted, without its secret part, and the steps", async () => {
    const view = await open(ADE_PAGE)
    expect(view.getByTestId("repair-link-title")).toHaveTextContent(
      "This link opens a page, not your calendar",
    )
    expect(view.getByText("ade.example.fr/direct/index.jsp…")).toBeOnTheScreen()
    expect(view.queryByText(/secret/)).toBeNull()
    expect(view.getByTestId("guide-picture-ade-copy")).toBeOnTheScreen()

    await press(view, "repair-link-open-page")
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://ade.example.fr/portal/",
      expect.anything(),
    )
  })

  it("imports the copied link with one button, with the same school and name", async () => {
    readClipboard.mockResolvedValue(`${NEW_LINK}\n`)
    addCalendarFromUrl.mockResolvedValue(ADDED)
    const view = await open(ADE_PAGE)
    await press(view, "repair-link-submit")

    expect(addCalendarFromUrl).toHaveBeenCalledWith(NEW_LINK, {
      name: "L3",
      schoolName: "École du Coin",
      firstFailure: "ade_page_new",
    })
    expect(router.replace).toHaveBeenCalledWith({
      pathname: "/calendar-import-result",
      params: { calendar: "srv-id" },
    })
  })

  it("does not send the same link again", async () => {
    readClipboard.mockResolvedValue(PAGE)
    const view = await open(ADE_PAGE)
    await press(view, "repair-link-submit")
    expect(view.getByTestId("repair-link-field-error")).toHaveTextContent(
      /just failed/,
    )
    expect(addCalendarFromUrl).not.toHaveBeenCalled()
  })

  it("explains the next link too, with an empty field", async () => {
    readClipboard.mockResolvedValue("https://ade.example.fr/other")
    addCalendarFromUrl.mockRejectedValue(refused(ADE_PAGE))
    const view = await open(ADE_PAGE)
    await press(view, "repair-link-submit")

    expect(view.getByText("ade.example.fr/other")).toBeOnTheScreen()
    expect(view.getByTestId("repair-link-input").props.value).toBe("")
    // After two links, the student can also ask us.
    await press(view, "repair-link-report")
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/feedback",
      params: expect.objectContaining({
        calendarUrl: "https://ade.example.fr/other",
      }),
    })
  })

  it("asks which screen looks like theirs, then shows its steps", async () => {
    const view = await open(failure({ reason: "login_page" }))
    await press(view, "repair-link-screen-ade_export")
    expect(view.getByTestId("guide-picture-ade-generate")).toBeOnTheScreen()
    await press(view, "repair-link-other-screen")
    expect(
      view.getByTestId("repair-link-screen-hyperplanning"),
    ).toBeOnTheScreen()
  })

  it("keeps the steps picked until a link tells another screen", async () => {
    mockGuide = "ade-share"
    const view = await open(failure({ reason: "no_classes", software: "ade" }))
    await press(view, "repair-link-other-screen")
    await press(view, "repair-link-screen-ade_export")
    const paste = async (link: string, next: ImportFailure) => {
      readClipboard.mockResolvedValue(link)
      addCalendarFromUrl.mockRejectedValueOnce(refused(next))
      await press(view, "repair-link-submit")
    }
    await paste(NEW_LINK, failure({ reason: "cut_link", software: "ade" }))
    expect(view.getByTestId("guide-picture-ade-generate")).toBeOnTheScreen()
    await paste(PAGE, ADE_PAGE)
    expect(view.getByTestId("guide-picture-ade-copy")).toBeOnTheScreen()
  })

  it("asks only between the two screens of ADE for a school that has it", async () => {
    mockSchool = "ade"
    mockGuide = "ade"
    const view = await open(failure({ reason: "login_page" }))
    expect(view.getByTestId("repair-link-screen-ade_share")).toBeOnTheScreen()
    expect(view.queryByTestId("repair-link-screen-hyperplanning")).toBeNull()
  })

  it("knows the guide just read for a school out of the list too", async () => {
    mockGuide = "hplanning"
    const view = await open(failure({ reason: "login_page" }))
    expect(view.getByTestId("repair-link-other-screen")).toBeOnTheScreen()
    expect(view.queryByTestId("repair-link-screen-ade_export")).toBeNull()
  })

  it("keeps a private text of the clipboard on the phone", async () => {
    readClipboard.mockResolvedValue("See you at 6")
    const view = await open(ADE_PAGE)
    await press(view, "repair-link-submit")
    expect(view.getByTestId("repair-link-field-error")).toHaveTextContent(
      /is not a link/,
    )
    expect(view.getByTestId("repair-link-input").props.value).toBe("")
    expect(addCalendarFromUrl).not.toHaveBeenCalled()
  })

  it("moves the screen reader to what replaces the last words", async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "setAccessibilityFocus")
      .mockImplementation(() => undefined)
    const view = await open(failure({ reason: "login_page" }))
    expect(focus).not.toHaveBeenCalled()
    await press(view, "repair-link-screen-ade_export")
    expect(focus).toHaveBeenCalledTimes(1)

    readClipboard.mockResolvedValue("https://ade.example.fr/other")
    addCalendarFromUrl.mockRejectedValue(refused(ADE_PAGE))
    await press(view, "repair-link-submit")
    expect(focus).toHaveBeenCalledTimes(2)
    focus.mockRestore()
  })

  it("leaves nothing else to press while a link is tried", async () => {
    mockHandoff = "qr"
    addCalendarFromUrl.mockReturnValue(new Promise(() => {}))
    const view = await open(failure({ reason: "school_not_answering" }), PAGE)
    await press(view, "repair-link-try-again")
    await press(view, "repair-link-scan-again")
    expect(router.back).not.toHaveBeenCalled()
  })

  it("does not leave for the browser while the new link is tried", async () => {
    readClipboard.mockResolvedValue(NEW_LINK)
    addCalendarFromUrl.mockReturnValue(new Promise(() => {}))
    const view = await open(ADE_PAGE)
    await press(view, "repair-link-submit")
    await press(view, "repair-link-open-page")
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(1)
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled()
  })

  it("asks nothing again after the screen picked in the guide", async () => {
    mockSchool = "ade"
    mockGuide = "ade-export"
    const view = await open(failure({ reason: "login_page" }))
    expect(view.getByTestId("guide-picture-ade-generate")).toBeOnTheScreen()
  })

  it("tries the same link again in one tap when the school is slow", async () => {
    addCalendarFromUrl.mockResolvedValue(ADDED)
    const view = await open(
      failure({ reason: "school_not_answering" }),
      NEW_LINK,
    )
    expect(view.getByTestId("repair-link-pasted")).toBeOnTheScreen()
    // It stays there after asking for another link.
    await press(view, "repair-link-other-link")
    expect(view.getByTestId("repair-link-input")).toBeOnTheScreen()
    await press(view, "repair-link-try-again")
    expect(addCalendarFromUrl).toHaveBeenCalledWith(
      NEW_LINK,
      expect.objectContaining({ firstFailure: "school_not_answering" }),
    )
  })

  it("offers what is left when only the school can repair its links", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction", activityType: undefined })
    const view = await open(failure({ reason: "school_only" }))
    expect(view.queryByTestId("repair-link-input")).toBeNull()
    await press(view, "repair-link-by-hand")
    expect(router.push).toHaveBeenCalledWith("/personal-event-form")
    await press(view, "repair-link-message")
    expect(share).toHaveBeenCalledTimes(1)

    // Adding by hand stays there after asking for another link.
    await press(view, "repair-link-other-link")
    expect(view.getByTestId("repair-link-input")).toBeOnTheScreen()
    expect(view.getByTestId("repair-link-by-hand")).toBeOnTheScreen()
  })

  it("keeps the step when TimeCalendar has a problem", async () => {
    readClipboard.mockResolvedValue(NEW_LINK)
    addCalendarFromUrl.mockRejectedValue(new TypeError("no network"))
    const view = await open(ADE_PAGE)
    await press(view, "repair-link-submit")

    expect(view.getByTestId("repair-link-broken")).toBeOnTheScreen()
    expect(view.getByTestId("repair-link-input").props.value).toBe(NEW_LINK)
    expect(recordUnknownError).toHaveBeenCalledTimes(1)
  })

  it("goes back to the camera after a code", async () => {
    mockHandoff = "qr"
    const view = await open(failure({ reason: "login_code" }), "secret")
    expect(view.queryByText(/secret/)).toBeNull()
    await press(view, "repair-link-scan-again")
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it("goes to the choice of the method when nothing failed", async () => {
    mockFailed = null
    const view = await render(<RepairLinkScreen />)
    expect(view.toJSON()).toBeNull()
    expect(router.replace).toHaveBeenCalledWith("/onboarding/import")
  })
})
