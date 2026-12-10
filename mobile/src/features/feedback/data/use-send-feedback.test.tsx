import { onlineManager } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react-native"

import { ApiError, customFetch } from "@/api/mutator"
import { useUserCalendars } from "@/features/calendar-sources"
import { recordUnknownError } from "@/firebase"
import { createTestQueryClient } from "@/test-support/query-client"

import { buildFeedbackDto, useSendFeedback } from "./use-send-feedback"

jest.mock("@/api/mutator")
jest.mock("@/features/calendar-sources", () => ({
  useUserCalendars: jest.fn(),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("./device-info", () => ({ getDeviceInfo: () => "device-info" }))

const mockFetch = customFetch as jest.Mock
const mockCalendars = useUserCalendars as jest.Mock

const queryHarness = createTestQueryClient()
const wrapper = queryHarness.wrapper

beforeEach(() => {
  jest.clearAllMocks()
  mockFetch.mockResolvedValue(undefined)
  mockCalendars.mockReturnValue([
    { id: "visible" },
    { id: "hidden", visible: false },
  ])
})

afterEach(() => queryHarness.clear())

it("builds standard and optional-context DTOs without unsupported fields", () => {
  expect(
    buildFeedbackDto({ email: "a@b.fr", message: "hello" }, ["one"], "device"),
  ).toEqual({
    email: "a@b.fr",
    message: "hello",
    calendarIds: ["one"],
    deviceInfo: "device",
  })
  expect(
    buildFeedbackDto(
      {
        email: "a@b.fr",
        message: "hello",
        calendarUrl: " https://example.fr/a.ics ",
        schoolId: " school ",
        schoolName: " University ",
        calendarName: "  L3 Informatique  ",
      },
      [],
      "device",
    ),
  ).toEqual({
    email: "a@b.fr",
    message: "hello",
    calendarIds: [],
    deviceInfo: "device",
    calendarUrl: "https://example.fr/a.ics",
    schoolId: "school",
    schoolName: "University",
    calendarName: "L3 Informatique",
  })
})

// A skipped programme step must OMIT the key rather than send a blank value,
// and gradeName stays unsent — "formation" is a programme of study, not a grade
// (TIM-274), so reusing that field would mislabel every report.
it("omits an empty or whitespace-only calendarName, and never sends gradeName", () => {
  const dto = buildFeedbackDto(
    {
      email: "a@b.fr",
      message: "hello",
      schoolName: "École du Coin",
      calendarName: "   ",
    },
    [],
    "device",
  )
  expect(Object.keys(dto)).not.toContain("calendarName")
  expect(Object.keys(dto)).not.toContain("gradeName")
  expect(dto.schoolName).toBe("École du Coin")
})

it("POSTs every held calendar id through the real generated mutation", async () => {
  const { result } = await renderHook(() => useSendFeedback(), { wrapper })
  await act(async () => {
    await result.current.sendFeedback({ email: "a@b.fr", message: "hello" })
  })
  expect(mockFetch).toHaveBeenCalledWith("/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "a@b.fr",
      message: "hello",
      calendarIds: ["visible", "hidden"],
      deviceInfo: "device-info",
    }),
  })
  expect(result.current.isPending).toBe(false)
  await act(async () => result.current.reset())
  await waitFor(() => expect(result.current.isPending).toBe(false))
})

it("records a static 503 through the body-free shared write controller", async () => {
  const error = new ApiError(503, {
    statusCode: 503,
    message: "Contact service is temporarily unavailable. Please try again.",
    error: "Service Unavailable",
  })
  mockFetch.mockRejectedValue(error)
  const { result } = await renderHook(() => useSendFeedback(), { wrapper })
  let sent: boolean | undefined
  await act(async () => {
    sent = await result.current.sendFeedback({
      email: "private@example.fr",
      message: "private body",
    })
  })
  expect(sent).toBe(false)
  expect(recordUnknownError).toHaveBeenCalledWith(
    error,
    "feedback/contact-submit",
  )
  expect(result.current.failed).toBe(true)
  await waitFor(() => expect(result.current.isPending).toBe(false))
})

// Regression (G3-M7): under the default "online" network mode an offline submit
// paused with isPending true until the network returned, freezing the form.
it("fails an offline submit at once instead of pausing it", async () => {
  mockFetch.mockRejectedValue(new TypeError("Network request failed"))
  onlineManager.setOnline(false)
  try {
    const { result } = await renderHook(() => useSendFeedback(), { wrapper })
    let sent: boolean | undefined
    await act(async () => {
      sent = await result.current.sendFeedback({
        email: "a@b.fr",
        message: "hello",
      })
    })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(sent).toBe(false)
    expect(result.current.failed).toBe(true)
    await waitFor(() => expect(result.current.isPending).toBe(false))
  } finally {
    onlineManager.setOnline(true)
  }
})
