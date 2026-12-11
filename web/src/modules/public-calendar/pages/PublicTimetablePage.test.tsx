import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  pointApiAtTestServer,
  TEST_API_URL,
} from "@/modules/calendar/testing/serverFnStub"
import { server } from "@/test/msw"
import { renderWithProvidersAsync } from "@/test/render"
import { PublicTimetablePage } from "./PublicTimetablePage"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const TOKEN = "sharedtoken123"

const syncedCalendar = {
  calendar: {
    id: "c1",
    token: TOKEN,
    name: "L3 Informatique · Lyon 1",
    schoolId: "s1",
    schoolName: "Université d'exemple",
    lastUpdatedAt: "2026-12-11T09:00:00.000Z",
  },
  events: [
    {
      uid: "algo",
      title: "Algorithmique",
      startsAt: "2026-12-14T08:30:00.000Z",
      endsAt: "2026-12-14T10:00:00.000Z",
      type: "cm",
      color: "#3B82F6",
      location: "Amphi A",
    },
  ],
}

const syncReturns = (resolver: () => Response) =>
  server.use(http.post(`${TEST_API_URL}/calendars/sync`, resolver))

const renderPage = (token = TOKEN) =>
  renderWithProvidersAsync(<PublicTimetablePage token={token} />, {
    route: `/c/${token}`,
  })

describe("PublicTimetablePage", () => {
  beforeEach(() => {
    pointApiAtTestServer()
  })

  it("shows the shared timetable", async () => {
    syncReturns(() => HttpResponse.json([syncedCalendar]))
    await renderPage()
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "L3 Informatique · Lyon 1",
      }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole("button", { name: /Ouvrir dans l['’]app web/i })
        .length,
    ).toBeGreaterThan(0)
  })

  it("says the timetable does not exist when the link points to none", async () => {
    syncReturns(() => HttpResponse.json([]))
    await renderPage()
    expect(
      await screen.findByRole("heading", { name: /introuvable/i }),
    ).toBeInTheDocument()
  })

  it("treats a 404 as an unknown timetable", async () => {
    syncReturns(() => new HttpResponse(null, { status: 404 }))
    await renderPage()
    expect(
      await screen.findByRole("heading", { name: /introuvable/i }),
    ).toBeInTheDocument()
  })

  it("never sends a malformed token", async () => {
    // No handler: any request would fail the test (onUnhandledRequest: error).
    await renderPage("bad")
    expect(
      await screen.findByRole("heading", { name: /introuvable/i }),
    ).toBeInTheDocument()
  })

  it("offers a retry when the service fails, then recovers", async () => {
    let calls = 0
    syncReturns(() => {
      calls += 1
      return calls <= 2
        ? new HttpResponse(null, { status: 500 })
        : HttpResponse.json([syncedCalendar])
    })
    await renderPage()
    // The query retries once (after a second) before giving up.
    expect(
      await screen.findByText(
        "Impossible de charger cet emploi du temps",
        {},
        { timeout: 4000 },
      ),
    ).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(TOKEN)

    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }))
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "L3 Informatique · Lyon 1",
      }),
    ).toBeInTheDocument()
  })
})
