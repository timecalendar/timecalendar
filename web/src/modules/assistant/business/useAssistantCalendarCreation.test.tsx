import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PUBLIC_ENV_GLOBAL } from "@/lib/env"
import { useAssistantStore } from "@/modules/assistant/store/assistantStore"
import { server } from "@/test/msw"
import { renderWithProviders } from "@/test/render"
import { useAssistantCalendarCreation } from "./useAssistantCalendarCreation"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const API_URL = "http://api.test"

const ImportButton = () => {
  const { createCalendar, isPending } = useAssistantCalendarCreation()
  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => createCalendar("https://example.com/calendar.ics")}
    >
      Importer
    </button>
  )
}

describe("useAssistantCalendarCreation", () => {
  beforeEach(() => {
    window[PUBLIC_ENV_GLOBAL] = { NEXT_PUBLIC_BACKEND_URL: API_URL }
  })

  afterEach(() => {
    delete window[PUBLIC_ENV_GLOBAL]
    Reflect.deleteProperty(window, "NativeApp")
  })

  it("creates the session's calendar and hands its token to the app", async () => {
    const postMessage = vi.fn()
    Object.assign(window, { NativeApp: { postMessage } })
    useAssistantStore.setState({
      school: { id: "school-1", name: "INSA Lyon" },
      schoolName: undefined,
      gradeName: undefined,
    })
    let body: unknown
    server.use(
      http.post(`${API_URL}/calendars`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ token: "token-1" })
      }),
    )

    renderWithProviders(<ImportButton />, { route: "/assistants/steps" })
    await userEvent.click(
      await screen.findByRole("button", { name: "Importer" }),
    )

    await waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(
        JSON.stringify({
          name: "calendarCreated",
          payload: { token: "token-1" },
        }),
      ),
    )
    expect(body).toEqual({
      url: "https://example.com/calendar.ics",
      name: "TimeCalendar",
      schoolId: "school-1",
      customData: null,
    })
  })
})
