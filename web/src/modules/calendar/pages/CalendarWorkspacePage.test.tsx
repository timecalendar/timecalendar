import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { renderWithProvidersAsync } from "@/test/render"
import { useWorkspaceStore } from "../store/calendarStore"
import { EMPTY_WORKSPACE } from "../store/workspaceReducers"
import { pointApiAtTestServer, TEST_API_URL } from "../testing/serverFnStub"
import { CalendarWorkspacePage } from "./CalendarWorkspacePage"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const TOKEN = "token-one-abc"

const saveCalendar = () =>
  useWorkspaceStore.getState().actions.addCalendar({
    token: TOKEN,
    name: "Master MIAGE",
  })

const renderPage = () =>
  renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })

const sidebar = () =>
  screen.getByRole("complementary", { name: "Calendriers et navigation" })

describe("CalendarWorkspacePage", () => {
  beforeEach(() => {
    localStorage.clear()
    useWorkspaceStore.setState(EMPTY_WORKSPACE)
    pointApiAtTestServer()
  })

  it("welcomes a new student and opens the add-calendar dialog", async () => {
    await renderPage()
    expect(
      await screen.findByRole("heading", {
        name: /Ajoutez votre emploi du temps/i,
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /démo/i }),
    ).not.toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: /Ouvrir un lien partagé/i }),
    )
    expect(
      await screen.findByRole("textbox", { name: /Lien partagé ou code/ }),
    ).toBeVisible()
    expect(useWorkspaceStore.getState().calendars).toHaveLength(0)
  })

  it("syncs the saved calendars in the background", async () => {
    let requested: unknown = null
    server.use(
      http.post(`${TEST_API_URL}/calendars/sync`, async ({ request }) => {
        requested = await request.json()
        return HttpResponse.json([
          {
            calendar: { id: "srv", token: TOKEN, name: "Serveur" },
            events: [
              {
                uid: "algo",
                title: "Algorithmique",
                startsAt: "2026-12-14T08:30:00.000Z",
                endsAt: "2026-12-14T10:00:00.000Z",
              },
            ],
          },
        ])
      }),
    )
    saveCalendar()
    await renderPage()

    expect(await within(sidebar()).findByText("Master MIAGE")).toBeVisible()
    await vi.waitFor(() =>
      expect(
        useWorkspaceStore.getState().eventCache[TOKEN]?.events,
      ).toHaveLength(1),
    )
    expect(requested).toEqual({ tokens: [TOKEN] })
    // The student's own name for the calendar survives the sync.
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("Master MIAGE")
  })

  it("keeps the cached calendars when the sync fails", async () => {
    server.use(
      http.post(
        `${TEST_API_URL}/calendars/sync`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    )
    saveCalendar()
    await renderPage()
    expect(await within(sidebar()).findByText("Master MIAGE")).toBeVisible()
    expect(
      screen.queryByText("Une erreur est survenue"),
    ).not.toBeInTheDocument()
  })
})
