import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router, useLocalSearchParams } from "expo-router"
import { Alert, StyleSheet, TextInput } from "react-native"

import {
  getRememberedEmail,
  setRememberedEmail,
  useSendFeedback,
} from "@/features/feedback/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { Colors, MinTouchTarget, Spacing } from "@/theme"

import FeedbackScreen, { normalizeFeedbackParam } from "./feedback-screen"

jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Stack: { Screen: () => null },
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
const sendFeedback = jest.fn()
const reset = jest.fn()

beforeEach(async () => {
  jest.clearAllMocks()
  await i18n.changeLanguage("en")
  mockParams.mockReturnValue({})
  mockGetRememberedEmail.mockReturnValue("")
  mockUseSendFeedback.mockReturnValue({
    sendFeedback,
    isPending: false,
    failed: false,
    reset,
  })
})

it.each([390, 768, 800, 1024])(
  "keeps the keyboard-safe form in a readable lane at %ipx",
  async (width) => {
    const view = await render(<FeedbackScreen />)
    await act(() =>
      fireEvent(view.getByTestId("feedback-keyboard-layout"), "layout", {
        nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } },
        persist: jest.fn(),
      }),
    )
    expect(
      StyleSheet.flatten(view.getByTestId("feedback-layout-owner").props.style)
        .paddingTop ?? 0,
    ).toBe(0)
    expect(
      StyleSheet.flatten(
        view.getByTestId("feedback-scroll-owner").props.contentContainerStyle,
      ),
    ).toMatchObject({ paddingTop: Spacing.four })
    for (const testID of ["feedback-scroll-owner", "feedback-action-region"]) {
      expect(
        StyleSheet.flatten(
          testID === "feedback-scroll-owner"
            ? view.getByTestId(testID).props.contentContainerStyle
            : view.getByTestId(testID).props.style,
        ),
      ).toMatchObject({
        maxWidth: width < 600 ? 688 : 768,
        paddingHorizontal: width < 600 ? 24 : 64,
      })
    }
  },
)

describe.each(["ios", "android"] as const)(
  "FeedbackScreen on %s",
  (platform) => {
    usePlatform(platform)

    it("keeps one scroll body before a semantic sibling action region", async () => {
      const view = await render(<FeedbackScreen />)
      const body = view.getByTestId("feedback-scroll-owner")
      const actions = view.getByTestId("feedback-action-region")
      const submit = view.getByTestId("feedback-submit")
      expect(body.props.keyboardShouldPersistTaps).toBe("handled")
      expect(body).toContainElement(view.getByTestId("feedback-email-input"))
      expect(body).toContainElement(view.getByTestId("feedback-message-input"))
      expect(body).not.toContainElement(submit)
      expect(actions).toContainElement(submit)
      expect(StyleSheet.flatten(actions.props.style)).toMatchObject({
        gap: Spacing.two,
        paddingTop: Spacing.three,
        paddingBottom: Spacing.four,
      })
      expect(StyleSheet.flatten(submit.props.style)).toMatchObject({
        minHeight: MinTouchTarget,
        backgroundColor: Colors.light.primaryStrong,
      })
      expect(submit.props.accessibilityLabel).toBe("Send")
      expect(submit.props.accessibilityState).toEqual({
        disabled: false,
        busy: false,
      })
    })
  },
)

it("normalizes scalar, array, empty, and bounded route params", () => {
  expect(normalizeFeedbackParam(" value ")).toBe("value")
  expect(normalizeFeedbackParam([" first ", "second"])).toBe("first")
  expect(normalizeFeedbackParam(" ")).toBeUndefined()
  expect(normalizeFeedbackParam(undefined)).toBeUndefined()
  expect(normalizeFeedbackParam("a".repeat(3_000))).toHaveLength(2_048)
})

it("renders accessible fields and rejects an empty form locally", async () => {
  const { queryAllByRole, getByTestId, getByText } = await render(
    <FeedbackScreen />,
  )
  expect(queryAllByRole("header")).toHaveLength(0)
  expect(getByTestId("feedback-email-input").props.returnKeyType).toBe("next")
  expect(getByTestId("feedback-message-input").props.multiline).toBe(true)
  await fireEvent.press(getByTestId("feedback-submit"))
  expect(getByText("Enter your e-mail address.").props.accessibilityRole).toBe(
    "alert",
  )
  expect(getByText("Enter your message.").props.accessibilityRole).toBe("alert")
  expect(getByTestId("feedback-email-input")).toHaveProp(
    "accessibilityHint",
    "Enter your e-mail address.",
  )
  expect(getByTestId("feedback-message-input")).toHaveProp(
    "accessibilityHint",
    "Enter your message.",
  )
  expect(sendFeedback).not.toHaveBeenCalled()
  await fireEvent.changeText(
    getByTestId("feedback-email-input"),
    "a@example.fr",
  )
  expect(
    getByTestId("feedback-email-input").props.accessibilityHint,
  ).toBeUndefined()
})

it("keeps next-key focus traversal wired to the multiline message field", async () => {
  const view = await render(<FeedbackScreen />)
  const email = view.getByTestId("feedback-email-input")
  const message = view.getByTestId("feedback-message-input")

  const focus = jest.spyOn(TextInput.prototype, "focus")

  expect(email.props.submitBehavior).toBe("submit")
  expect(message.props.multiline).toBe(true)
  expect(message.props.submitBehavior).toBe("newline")
  await fireEvent(email, "submitEditing")
  expect(focus).toHaveBeenCalledTimes(1)
  focus.mockRestore()
})

it("prefills remembered e-mail and submits normalized values with route context", async () => {
  mockGetRememberedEmail.mockReturnValue("remembered@example.fr")
  mockParams.mockReturnValue({
    calendarUrl: [" https://example.fr/a.ics "],
    schoolId: "school",
    schoolName: "University",
    calendarName: "  L3 Informatique  ",
  })
  sendFeedback.mockResolvedValue(true)
  const alert = jest.spyOn(Alert, "alert").mockImplementation()
  const { getByTestId } = await render(<FeedbackScreen />)
  expect(getByTestId("feedback-email-input").props.value).toBe(
    "remembered@example.fr",
  )
  await fireEvent.changeText(getByTestId("feedback-message-input"), "Hello")
  await fireEvent.press(getByTestId("feedback-submit"))
  await waitFor(() =>
    expect(sendFeedback).toHaveBeenCalledWith({
      email: "remembered@example.fr",
      message: "Hello",
      calendarUrl: "https://example.fr/a.ics",
      schoolId: "school",
      schoolName: "University",
      calendarName: "L3 Informatique",
    }),
  )
  expect(setRememberedEmail).toHaveBeenCalledWith("remembered@example.fr")
  expect(alert).toHaveBeenCalledWith(
    "Message sent",
    "Thanks for your message!",
    [expect.objectContaining({ text: "Close" })],
  )
  const close = alert.mock.calls[0]?.[2]?.[0]
  close?.onPress?.()
  expect(router.back).toHaveBeenCalled()
  alert.mockRestore()
})

// Regression (G3-M7): a send settling after the user left alerted, then popped
// a route, on whatever screen was showing.
it("never alerts or navigates back once the screen has unmounted", async () => {
  let settle: (sent: boolean) => void = () => {}
  sendFeedback.mockReturnValue(
    new Promise<boolean>((resolve) => {
      settle = resolve
    }),
  )
  const alert = jest.spyOn(Alert, "alert").mockImplementation()
  const view = await render(<FeedbackScreen />)
  await fireEvent.changeText(
    view.getByTestId("feedback-email-input"),
    "student@example.fr",
  )
  await fireEvent.changeText(view.getByTestId("feedback-message-input"), "Hi")
  await fireEvent.press(view.getByTestId("feedback-submit"))
  await waitFor(() => expect(sendFeedback).toHaveBeenCalled())
  await view.unmount()
  await act(async () => settle(true))
  expect(alert).not.toHaveBeenCalled()
  expect(router.back).not.toHaveBeenCalled()
  alert.mockRestore()
})

it.each([
  ["en", "Your message was not sent. Please try again."],
  ["fr", "Votre message n’a pas été envoyé. Veuillez réessayer."],
] as const)(
  "retains input, announces retry guidance, and permits retry after a 503 in %s",
  async (locale, guidance) => {
    await i18n.changeLanguage(locale)
    mockUseSendFeedback.mockReturnValue({
      sendFeedback,
      isPending: false,
      failed: true,
      reset,
    })
    sendFeedback.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const alert = jest.spyOn(Alert, "alert").mockImplementation()
    const { getByTestId, getByText } = await render(<FeedbackScreen />)
    await fireEvent.changeText(
      getByTestId("feedback-email-input"),
      "student@example.fr",
    )
    await fireEvent.changeText(
      getByTestId("feedback-message-input"),
      "Private message",
    )
    await fireEvent.press(getByTestId("feedback-submit"))

    const error = getByText(guidance)
    expect(getByTestId("feedback-submit-error")).toContainElement(error)
    expect(getByTestId("feedback-action-region")).toContainElement(error)
    expect(getByTestId("feedback-email-input").props.value).toBe(
      "student@example.fr",
    )
    expect(getByTestId("feedback-message-input").props.value).toBe(
      "Private message",
    )
    expect(
      getByTestId("feedback-submit").props.accessibilityState.disabled,
    ).toBe(false)

    await fireEvent.press(getByTestId("feedback-submit"))
    expect(sendFeedback).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(alert).toHaveBeenCalled())
    alert.mockRestore()
  },
)

it("disables duplicate submit and exposes pending status", async () => {
  mockUseSendFeedback.mockReturnValue({
    sendFeedback,
    isPending: true,
    failed: false,
    reset,
  })
  const { getByTestId, getByText } = await render(<FeedbackScreen />)
  expect(getByTestId("feedback-submit").props.accessibilityState).toEqual({
    disabled: true,
    busy: true,
  })
  expect(getByText("Sending…").props.accessibilityLiveRegion).toBe("polite")
  expect(StyleSheet.flatten(getByText("Sending…").props.style)).toMatchObject({
    color: Colors.light.textSecondary,
  })
  for (const id of ["feedback-email-input", "feedback-message-input"]) {
    expect(getByTestId(id).props.editable).toBe(false)
    expect(getByTestId(id).props.accessibilityState).toEqual({
      disabled: true,
    })
  }
  await fireEvent.press(getByTestId("feedback-submit"))
  expect(sendFeedback).not.toHaveBeenCalled()
})

it("synchronously ignores a rapid second submit before pending renders", async () => {
  sendFeedback.mockResolvedValue(false)
  const { getByTestId } = await render(<FeedbackScreen />)
  await fireEvent.changeText(
    getByTestId("feedback-email-input"),
    "student@example.fr",
  )
  await fireEvent.changeText(getByTestId("feedback-message-input"), "Hello")
  const submit = getByTestId("feedback-submit")
  type TestFiber = {
    memoizedProps?: { onPress?: () => void }
    return?: TestFiber | null
  }
  let fiber: TestFiber | undefined = (
    submit as unknown as { unstable_fiber: TestFiber }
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
