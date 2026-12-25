import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router, useLocalSearchParams } from "expo-router"
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  StyleSheet,
  TextInput,
} from "react-native"

import { haptics } from "@/design"
import {
  getRememberedEmail,
  setRememberedEmail,
  useSendFeedback,
} from "@/features/feedback/data"
import i18n from "@/i18n"
import { renderHeaderSide } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { Colors, PageRhythm } from "@/theme"

import FeedbackScreen, { normalizeFeedbackParam } from "./feedback-screen"

jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useLocalSearchParams: jest.fn(),
}))
jest.mock("@/features/feedback/data", () => ({
  getRememberedEmail: jest.fn(),
  setRememberedEmail: jest.fn(),
  useSendFeedback: jest.fn(),
}))

const mockParams = useLocalSearchParams as jest.Mock
const mockUseSendFeedback = useSendFeedback as jest.Mock
const mockGetRememberedEmail = getRememberedEmail as jest.Mock
const mockBack = router.back as jest.Mock
const sendFeedback = jest.fn()
const reset = jest.fn()
let mockAlert: jest.SpiedFunction<typeof Alert.alert>
let success: jest.SpiedFunction<typeof haptics.success>
let error: jest.SpiedFunction<typeof haptics.error>

type View = Awaited<ReturnType<typeof render>>
const sendButton = (view: View) => view.getByTestId("toolbar-button-checkmark")
const cancelButton = (view: View) => view.getByTestId("toolbar-button-xmark")

async function fill(view: View, email: string, message: string) {
  await fireEvent.changeText(view.getByTestId("feedback-email-input"), email)
  await fireEvent.changeText(
    view.getByTestId("feedback-message-input"),
    message,
  )
}

beforeEach(async () => {
  jest.clearAllMocks()
  stackToolbarMock.reset()
  await i18n.changeLanguage("en")
  mockAlert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
  success = jest.spyOn(haptics, "success").mockImplementation(() => undefined)
  error = jest.spyOn(haptics, "error").mockImplementation(() => undefined)
  mockParams.mockReturnValue({})
  mockGetRememberedEmail.mockReturnValue("")
  mockUseSendFeedback.mockReturnValue({
    sendFeedback,
    isPending: false,
    failed: false,
    reset,
  })
})

afterEach(() => {
  mockAlert.mockRestore()
  success.mockRestore()
  error.mockRestore()
})

it("normalizes scalar, array, empty, and bounded route params", () => {
  expect(normalizeFeedbackParam(" value ")).toBe("value")
  expect(normalizeFeedbackParam([" first ", "second"])).toBe("first")
  expect(normalizeFeedbackParam(" ")).toBeUndefined()
  expect(normalizeFeedbackParam(undefined)).toBeUndefined()
  expect(normalizeFeedbackParam("a".repeat(3_000))).toHaveLength(2_048)
})

describe("on iOS", () => {
  usePlatform("ios")

  it("titles the sheet and pairs an xmark Cancel with a prominent Send", async () => {
    const view = await render(<FeedbackScreen />)
    expect(stackToolbarMock.screenOptions.title).toBe("Feedback")
    expect(cancelButton(view)).toHaveProp("accessibilityLabel", "Cancel")
    expect(sendButton(view)).toHaveProp("accessibilityLabel", "Send")
    expect(sendButton(view).props.variant).toBe("prominent")
    expect(sendButton(view).props.tintColor).toBe(Colors.light.primaryStrong)
    expect(view.queryByTestId("feedback-submit")).toBeNull()
    expect(view.queryByText("Sending…")).toBeNull()
  })

  it("lays the fields out as one keyboard-aware inset-grouped form", async () => {
    const view = await render(<FeedbackScreen />)
    const body = view.getByTestId("feedback-scroll-owner")
    expect(body.props.keyboardShouldPersistTaps).toBe("handled")
    expect(body.props.keyboardDismissMode).toBe("interactive")
    expect(body).toContainElement(view.getByTestId("feedback-email-cell"))
    expect(body).toContainElement(view.getByTestId("feedback-message-cell"))
    const bodyStyle = StyleSheet.flatten(body.props.contentContainerStyle)
    expect(bodyStyle).toMatchObject({ paddingTop: PageRhythm.contentTop })
    expect(bodyStyle).not.toHaveProperty("gap")
    const footer = view.getByTestId("feedback-section-message-footer")
    expect(footer).toHaveTextContent(i18n.t("feedback.intro"), {
      exact: false,
    })
    expect(footer).toHaveTextContent(i18n.t("feedback.diagnosticNotice"), {
      exact: false,
    })
    // Apple asks for this before a message goes to an outside AI (5.1.2).
    expect(footer).toHaveTextContent(i18n.t("feedback.aiNotice"), {
      exact: false,
    })
    expect(view.queryByRole("switch")).toBeNull()
    expect(
      view.getByTestId("feedback-email-input").props.accessibilityLabel,
    ).toBe("E-mail address")
    expect(view.getByTestId("feedback-message-input").props.multiline).toBe(
      true,
    )
  })

  it.each([
    [
      "en",
      "Device info and calendar IDs are included to help us investigate.",
      "Device info, calendar IDs, and the calendar link are included to help us investigate.",
    ],
    [
      "fr",
      "Les infos de l’appareil et les identifiants de vos calendriers sont joints pour le diagnostic.",
      "Les infos de l’appareil, les identifiants de vos calendriers et le lien du calendrier sont joints pour le diagnostic.",
    ],
  ] as const)(
    "shows a concise diagnostic notice in %s with and without a calendar link",
    async (locale, baseNotice, noticeWithLink) => {
      await i18n.changeLanguage(locale)
      const view = await render(<FeedbackScreen />)
      expect(
        view.getByTestId("feedback-section-message-footer"),
      ).toHaveTextContent(baseNotice, { exact: false })
      expect(view.queryByRole("switch")).toBeNull()
      await view.unmount()

      mockParams.mockReturnValue({ calendarUrl: "https://example.fr/a.ics" })
      const withLinkView = await render(<FeedbackScreen />)
      expect(
        withLinkView.getByTestId("feedback-section-message-footer"),
      ).toHaveTextContent(noticeWithLink, { exact: false })
      expect(withLinkView.queryByRole("switch")).toBeNull()
    },
  )

  it("enables Send only once both fields hold text", async () => {
    const view = await render(<FeedbackScreen />)
    expect(sendButton(view)).toBeDisabled()
    await fill(view, "a@example.fr", "   ")
    expect(sendButton(view)).toBeDisabled()
    await fill(view, "a@example.fr", "Hi")
    expect(sendButton(view)).toBeEnabled()
  })

  it("rejects an invalid e-mail locally with an announced error", async () => {
    const view = await render(<FeedbackScreen />)
    await fill(view, "not-an-email", "Hi")
    await fireEvent.press(sendButton(view))
    expect(
      view.getByText("Your e-mail address is invalid.").props.accessibilityRole,
    ).toBe("alert")
    expect(sendFeedback).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledTimes(1)
    await fireEvent.changeText(
      view.getByTestId("feedback-email-input"),
      "a@example.fr",
    )
    expect(view.queryByText("Your e-mail address is invalid.")).toBeNull()
  })

  it("keeps next-key focus traversal wired to the multiline message field", async () => {
    const view = await render(<FeedbackScreen />)
    const email = view.getByTestId("feedback-email-input")
    const focus = jest.spyOn(TextInput.prototype, "focus")
    expect(email.props.submitBehavior).toBe("submit")
    expect(
      view.getByTestId("feedback-message-input").props.submitBehavior,
    ).toBe("newline")
    await fireEvent(email, "submitEditing")
    expect(focus).toHaveBeenCalledTimes(1)
    focus.mockRestore()
  })

  it("sends normalized values with route context, then dismisses with a success haptic", async () => {
    mockGetRememberedEmail.mockReturnValue("remembered@example.fr")
    mockParams.mockReturnValue({
      calendarUrl: [" https://example.fr/a.ics "],
      schoolId: "school",
      schoolName: "University",
      calendarName: "  L3 Informatique  ",
    })
    sendFeedback.mockResolvedValue(true)
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
    const view = await render(<FeedbackScreen />)
    expect(
      view.getByTestId("feedback-section-message-footer"),
    ).toHaveTextContent(i18n.t("feedback.diagnosticNoticeWithCalendarUrl"), {
      exact: false,
    })
    expect(view.getByTestId("feedback-email-input").props.value).toBe(
      "remembered@example.fr",
    )
    await fireEvent.changeText(
      view.getByTestId("feedback-message-input"),
      "Hello",
    )
    await fireEvent.press(sendButton(view))
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1))
    expect(sendFeedback).toHaveBeenCalledWith({
      email: "remembered@example.fr",
      message: "Hello",
      calendarUrl: "https://example.fr/a.ics",
      schoolId: "school",
      schoolName: "University",
      calendarName: "L3 Informatique",
    })
    expect(setRememberedEmail).toHaveBeenCalledWith("remembered@example.fr")
    expect(success).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith("Thanks for your message!")
    expect(mockAlert).not.toHaveBeenCalled()
    announce.mockRestore()
  })

  // Regression (G3-M7): a send settling after the user left popped a route on
  // whatever screen was showing.
  it("never navigates back once the screen has unmounted", async () => {
    let settle: (sent: boolean) => void = () => {}
    sendFeedback.mockReturnValue(
      new Promise<boolean>((resolve) => {
        settle = resolve
      }),
    )
    const view = await render(<FeedbackScreen />)
    await fill(view, "student@example.fr", "Hi")
    await fireEvent.press(sendButton(view))
    await waitFor(() => expect(sendFeedback).toHaveBeenCalled())
    await view.unmount()
    await act(async () => settle(true))
    expect(mockBack).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
  })

  it.each([
    ["en", "Your message was not sent. Please try again."],
    ["fr", "Votre message n’a pas été envoyé. Veuillez réessayer."],
  ] as const)(
    "keeps the draft, shows retry guidance and permits retry after a failure in %s",
    async (locale, guidance) => {
      await i18n.changeLanguage(locale)
      mockUseSendFeedback.mockReturnValue({
        sendFeedback,
        isPending: false,
        failed: true,
        reset,
      })
      sendFeedback.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      const view = await render(<FeedbackScreen />)
      await fill(view, "student@example.fr", "Private message")
      await fireEvent.press(sendButton(view))
      await waitFor(() => expect(error).toHaveBeenCalledTimes(1))

      const notice = view.getByText(guidance)
      expect(view.getByTestId("feedback-submit-error")).toContainElement(notice)
      expect(view.getByTestId("feedback-scroll-owner")).toContainElement(notice)
      expect(view.getByTestId("feedback-email-input").props.value).toBe(
        "student@example.fr",
      )
      expect(view.getByTestId("feedback-message-input").props.value).toBe(
        "Private message",
      )
      expect(mockBack).not.toHaveBeenCalled()

      await fireEvent.press(sendButton(view))
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1))
      expect(sendFeedback).toHaveBeenCalledTimes(2)
    },
  )

  it("swaps Send for a spinner and locks the form while sending", async () => {
    mockUseSendFeedback.mockReturnValue({
      sendFeedback,
      isPending: true,
      failed: false,
      reset,
    })
    const view = await render(<FeedbackScreen />)
    expect(view.queryByTestId("toolbar-button-checkmark")).toBeNull()
    expect(view.getByTestId("toolbar-view")).toBeOnTheScreen()
    expect(cancelButton(view)).toBeDisabled()
    expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
    for (const id of ["feedback-email-input", "feedback-message-input"]) {
      expect(view.getByTestId(id).props.editable).toBe(false)
    }
  })

  it("admits one send for a rapid double tap", async () => {
    sendFeedback.mockResolvedValue(false)
    const view = await render(<FeedbackScreen />)
    await fill(view, "student@example.fr", "Hello")
    // Two presses landing before React re-renders: call the handler twice.
    type TestFiber = {
      memoizedProps?: { onPress?: () => void }
      return?: TestFiber | null
    }
    let fiber: TestFiber | undefined = (
      sendButton(view) as unknown as { unstable_fiber: TestFiber }
    ).unstable_fiber
    let press: (() => void) | undefined
    while (fiber && !press) {
      press = fiber.memoizedProps?.onPress
      fiber = fiber.return ?? undefined
    }
    expect(press).toEqual(expect.any(Function))
    await act(async () => {
      press?.()
      press?.()
      await Promise.resolve()
    })
    expect(sendFeedback).toHaveBeenCalledTimes(1)
  })

  it("closes a clean sheet at once and keeps swipe-to-dismiss", async () => {
    const view = await render(<FeedbackScreen />)
    expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(true)
    await fireEvent.press(cancelButton(view))
    expect(mockAlert).not.toHaveBeenCalled()
    expect(mockBack).toHaveBeenCalledTimes(1)
  })

  it("asks before discarding a draft and locks swipe-to-dismiss", async () => {
    const view = await render(<FeedbackScreen />)
    await fireEvent.changeText(
      view.getByTestId("feedback-message-input"),
      "Draft",
    )
    expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
    await fireEvent.press(cancelButton(view))
    expect(mockBack).not.toHaveBeenCalled()
    const call = mockAlert.mock.calls[0]
    expect(call?.[0]).toBe("Discard this message?")
    const buttons = call?.[2] ?? []
    buttons[0]?.onPress?.()
    expect(mockBack).not.toHaveBeenCalled()
    await fireEvent.press(cancelButton(view))
    mockAlert.mock.calls[1]?.[2]?.[1]?.onPress?.()
    expect(mockBack).toHaveBeenCalledTimes(1)
  })
})

describe("on Android", () => {
  usePlatform("android")

  it("puts a filled Send in the full-screen dialog bar", async () => {
    sendFeedback.mockResolvedValue(true)
    const view = await render(<FeedbackScreen />)
    await fill(view, "student@example.fr", "Hello")
    const right = await renderHeaderSide(
      stackToolbarMock.screenOptions,
      "right",
    )
    await act(async () => {
      fireEvent.press(right.getByTestId("feedback-save"))
    })
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1))
    expect(sendFeedback).toHaveBeenCalledTimes(1)
  })

  it("routes hardware Back through the discard prompt on a draft", async () => {
    type BackListener = Parameters<typeof BackHandler.addEventListener>[1]
    const listeners: BackListener[] = []
    const add = jest
      .spyOn(BackHandler, "addEventListener")
      .mockImplementation((_event, handler) => {
        listeners.push(handler)
        return { remove: jest.fn() }
      })
    const view = await render(<FeedbackScreen />)
    await fireEvent.changeText(
      view.getByTestId("feedback-message-input"),
      "Draft",
    )
    let handled: boolean | null | undefined
    await act(async () => {
      handled = listeners[0]?.({} as Parameters<BackListener>[0])
    })
    expect(handled).toBe(true)
    expect(mockAlert).toHaveBeenCalledTimes(1)
    expect(mockBack).not.toHaveBeenCalled()
    add.mockRestore()
  })
})
