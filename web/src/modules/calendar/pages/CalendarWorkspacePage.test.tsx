import { StrictMode } from "react"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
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

const STORAGE_NOTICE =
  "Enregistré uniquement dans ce navigateur. Vider les données du site efface vos modifications. Chaque appareil reste indépendant pour le moment."

const originalStorageDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "storage",
)

beforeEach(() => {
  localStorage.clear()
  useWorkspaceStore.setState(EMPTY_WORKSPACE)
  pointApiAtTestServer()
  window.location.hash = ""
})

afterEach(() => {
  if (originalStorageDescriptor) {
    Object.defineProperty(navigator, "storage", originalStorageDescriptor)
  } else {
    Reflect.deleteProperty(navigator, "storage")
  }
})

describe("CalendarWorkspacePage", () => {
  it("welcomes a new student with the browser-only storage notice and opens the iCal tab without any shared-link UI", async () => {
    await renderPage()
    expect(
      await screen.findByRole("heading", {
        name: /Ajoutez votre emploi du temps/i,
      }),
    ).toBeInTheDocument()
    expect(screen.getByText(STORAGE_NOTICE)).toBeVisible()
    expect(
      screen.queryByRole("button", { name: /démo/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /Ouvrir un lien partagé/i }),
    ).not.toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: /Importer un lien iCal/i }),
    )
    expect(
      await screen.findByRole("textbox", { name: /Lien iCal/i }),
    ).toBeVisible()
    expect(
      screen.queryByRole("tab", { name: /Lien partagé/i }),
    ).not.toBeInTheDocument()
    expect(useWorkspaceStore.getState().calendars).toHaveLength(0)
  })

  it("ignores #import=<token> hashes without opening the add-calendar dialog", async () => {
    window.location.hash = "#import=sharedtoken42"
    await renderPage()
    expect(
      await screen.findByRole("heading", {
        name: /Ajoutez votre emploi du temps/i,
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("dialog", { name: /Ajouter un calendrier/i }),
    ).not.toBeInTheDocument()
  })

  it("requests persistent browser storage once on mount even under StrictMode", async () => {
    const persist = vi.fn(() => Promise.resolve(true))
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persist },
    })

    await renderWithProvidersAsync(
      <StrictMode>
        <CalendarWorkspacePage />
      </StrictMode>,
      { route: "/app" },
    )

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it("shows the browser-only storage notice in the sidebar footer when calendars exist", async () => {
    server.use(
      http.post(`${TEST_API_URL}/calendars/sync`, () => HttpResponse.json([])),
    )
    saveCalendar()
    await renderPage()

    expect(await within(sidebar()).findByText(STORAGE_NOTICE)).toBeVisible()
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

    await vi.waitFor(() =>
      expect(
        useWorkspaceStore.getState().eventCache[TOKEN]?.events,
      ).toHaveLength(1),
    )
    expect(requested).toEqual({ tokens: [TOKEN] })
    // A sync converges the calendar name from the server.
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("Serveur")
    expect(await within(sidebar()).findByText("Serveur")).toBeVisible()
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

describe("CalendarWorkspacePage — rename & sync convergence", () => {
  it("does not let an in-flight blank sync reset a rename that committed after the sync started", async () => {
    let syncCall = 0
    let releaseFirstSync: () => void = () => {}
    const firstSyncGate = new Promise<void>((resolve) => {
      releaseFirstSync = resolve
    })
    let firstSyncStarted: () => void = () => {}
    const firstSyncArrived = new Promise<void>((resolve) => {
      firstSyncStarted = resolve
    })

    server.use(
      http.post(`${TEST_API_URL}/calendars/sync`, async () => {
        syncCall += 1
        if (syncCall === 1) {
          firstSyncStarted()
          await firstSyncGate
          return HttpResponse.json([
            {
              calendar: { id: "srv", token: TOKEN, name: "" },
              events: [],
            },
          ])
        }
        return HttpResponse.json([
          {
            calendar: { id: "srv", token: TOKEN, name: "Nouveau" },
            events: [],
          },
        ])
      }),
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ id: "srv", token: TOKEN, name: "Nouveau" }),
      ),
    )

    saveCalendar()
    await renderPage()
    await firstSyncArrived

    const user = userEvent.setup()
    await user.click(
      within(sidebar()).getByRole("button", {
        name: "Options de Master MIAGE",
      }),
    )
    await user.click(screen.getByRole("menuitem", { name: "Renommer" }))
    const field = await screen.findByRole("textbox", { name: "Nom" })
    await user.clear(field)
    await user.type(field, "Nouveau")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    await vi.waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )

    // Observe every subsequent store transition to verify the stale blank
    // response never resets the renamed calendar back to the default label.
    const observedNames: string[] = []
    const unsubscribe = useWorkspaceStore.subscribe((state) => {
      const current = state.calendars[0]?.name
      if (current) observedNames.push(current)
    })

    // Now the stale first sync resolves with a blank server name.
    releaseFirstSync()
    await vi.waitFor(() => expect(syncCall).toBeGreaterThanOrEqual(2))
    unsubscribe()

    expect(observedNames).not.toContain("Mon emploi du temps")
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("Nouveau")
    expect(await within(sidebar()).findByText("Nouveau")).toBeVisible()
  })

  it("cancels a delayed sync for an earlier token set so removing a calendar cannot replay the old name", async () => {
    const SECOND_TOKEN = "token-two-xyz"
    let serverNameForFirst = "Ancien nom"
    let firstSyncCalls = 0
    let releaseDelayedFirstSync: () => void = () => {}
    const delayedFirstSyncGate = new Promise<void>((resolve) => {
      releaseDelayedFirstSync = resolve
    })
    let firstSyncStarted: () => void = () => {}
    const firstSyncArrived = new Promise<void>((resolve) => {
      firstSyncStarted = resolve
    })

    server.use(
      http.post(`${TEST_API_URL}/calendars/sync`, async ({ request }) => {
        const body = (await request.json()) as { tokens: string[] }
        if (body.tokens.length === 1 && body.tokens[0] === TOKEN) {
          firstSyncCalls += 1
          if (firstSyncCalls === 1) {
            firstSyncStarted()
            await delayedFirstSyncGate
            return HttpResponse.json([
              {
                calendar: { id: "srv-1", token: TOKEN, name: "Ancien nom" },
                events: [],
              },
            ])
          }
        }
        return HttpResponse.json(
          body.tokens.map((token) => ({
            calendar: {
              id: `srv-${token}`,
              token,
              name: token === TOKEN ? serverNameForFirst : "Second",
            },
            events: [],
          })),
        )
      }),
    )

    saveCalendar()
    await renderPage()
    await firstSyncArrived

    // Mobile renames A, and Web adds B before the initial [A] sync finishes.
    serverNameForFirst = "Renommé sur mobile"
    const second = useWorkspaceStore.getState().actions.addCalendar({
      token: SECOND_TOKEN,
      name: "Second",
    })
    await vi.waitFor(() =>
      expect(useWorkspaceStore.getState().calendars[0]?.name).toBe(
        "Renommé sur mobile",
      ),
    )

    // The delayed [A] response arrives AFTER [A, B] already succeeded.
    releaseDelayedFirstSync()
    await new Promise((resolve) => setTimeout(resolve, 20))

    // Removing B switches back to [A]; it must not replay the delayed old response.
    useWorkspaceStore.getState().actions.removeCalendar(second.id)
    await vi.waitFor(() =>
      expect(useWorkspaceStore.getState().calendars).toHaveLength(1),
    )
    await vi.waitFor(() => expect(firstSyncCalls).toBeGreaterThanOrEqual(2))

    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe(
      "Renommé sur mobile",
    )
    expect(
      await within(sidebar()).findByText("Renommé sur mobile"),
    ).toBeVisible()
  })
})
