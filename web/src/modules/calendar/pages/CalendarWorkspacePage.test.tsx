import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Toaster } from "@timecalendar/design/components"
import { server } from "@/test/msw"
import { renderWithProvidersAsync } from "@/test/render"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../store/calendarStore"
import { createMemoryBackend } from "../store/workspaceBackend"
import { refreshAnswer } from "../testing/refreshAnswer"
import { answerNothingOffered } from "../testing/clientConfiguration"
import { pointApiAtTestServer, TEST_API_URL } from "../testing/serverFnStub"
import { openTestWorkspace } from "../testing/workspace"
import { CalendarWorkspacePage } from "./CalendarWorkspacePage"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const TOKEN = "token-one-abc"

const saveCalendar = () =>
  workspaceActions.addCalendar({ token: TOKEN, name: "Master MIAGE" })

const renderPage = () =>
  renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })

const sidebar = () =>
  screen.getByRole("complementary", { name: "Calendriers et navigation" })

const findSidebar = () =>
  screen.findByRole("complementary", { name: "Calendriers et navigation" })

const STORAGE_NOTICE =
  "Enregistré uniquement dans ce navigateur. Vider les données du site efface vos modifications."

const originalStorageDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "storage",
)

beforeEach(async () => {
  await openTestWorkspace()
  pointApiAtTestServer()
  answerNothingOffered()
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

    await renderWithProvidersAsync(<CalendarWorkspacePage />, {
      route: "/app",
      reactStrictMode: true,
    })

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it("shows the browser-only storage notice in the sidebar footer when calendars exist", async () => {
    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
        HttpResponse.json(refreshAnswer([])),
      ),
    )
    await saveCalendar()
    await renderPage()

    expect(await within(sidebar()).findByText(STORAGE_NOTICE)).toBeVisible()
  })

  it("syncs the saved calendars in the background", async () => {
    let requested: unknown = null
    let syncMode: string | null = null
    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
        requested = await request.json()
        syncMode = request.headers.get("x-sync-mode")
        return HttpResponse.json(
          refreshAnswer([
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
          ]),
        )
      }),
    )
    await saveCalendar()
    await renderPage()

    await vi.waitFor(() =>
      expect(
        useWorkspaceStore.getState().eventCache[TOKEN]?.events,
      ).toHaveLength(1),
    )
    expect(requested).toEqual({ tokens: [TOKEN] })
    expect(syncMode).toBe("swr")
    // A sync converges the calendar name from the server.
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("Serveur")
    expect(await within(sidebar()).findByText("Serveur")).toBeVisible()
  })

  it("keeps the cached calendars when the sync fails", async () => {
    server.use(
      http.post(
        `${TEST_API_URL}/v1/calendars/sync`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    )
    await saveCalendar()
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
      http.post(`${TEST_API_URL}/v1/calendars/sync`, async () => {
        syncCall += 1
        if (syncCall === 1) {
          firstSyncStarted()
          await firstSyncGate
          return HttpResponse.json(
            refreshAnswer([
              {
                calendar: { id: "srv", token: TOKEN, name: "" },
                events: [],
              },
            ]),
          )
        }
        return HttpResponse.json(
          refreshAnswer([
            {
              calendar: { id: "srv", token: TOKEN, name: "Nouveau" },
              events: [],
            },
          ]),
        )
      }),
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ id: "srv", token: TOKEN, name: "Nouveau" }),
      ),
    )

    await saveCalendar()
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
      http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
        const body = (await request.json()) as { tokens: string[] }
        if (body.tokens.length === 1 && body.tokens[0] === TOKEN) {
          firstSyncCalls += 1
          if (firstSyncCalls === 1) {
            firstSyncStarted()
            await delayedFirstSyncGate
            return HttpResponse.json(
              refreshAnswer([
                {
                  calendar: { id: "srv-1", token: TOKEN, name: "Ancien nom" },
                  events: [],
                },
              ]),
            )
          }
        }
        return HttpResponse.json(
          refreshAnswer(
            body.tokens.map((token) => ({
              calendar: {
                id: `srv-${token}`,
                token,
                name: token === TOKEN ? serverNameForFirst : "Second",
              },
              events: [],
            })),
          ),
        )
      }),
    )

    await saveCalendar()
    await renderPage()
    await firstSyncArrived

    // Mobile renames A, and Web adds B before the initial [A] sync finishes.
    serverNameForFirst = "Renommé sur mobile"
    const second = await workspaceActions.addCalendar({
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
    await workspaceActions.removeCalendar(second!.value.id)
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

describe("CalendarWorkspacePage: opening and saving", () => {
  const welcome = () =>
    screen.queryByRole("heading", { name: /Ajoutez votre emploi du temps/i })

  it("never welcomes a returning student while their calendars are read", async () => {
    await saveCalendar()
    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
        HttpResponse.json(refreshAnswer([])),
      ),
    )
    const { calendars } = useWorkspaceStore.getState()
    await closeWorkspace()
    let answer: () => void = () => {}
    const asked = new Promise<void>((resolve) => {
      answer = resolve
    })
    const backend = createMemoryBackend()
    const row = { ...calendars[0]!, position: 0 }
    void openWorkspace(async () => {
      await asked
      await backend.transaction((tables) =>
        tables.save(new Map([["calendars", new Map([[row.id, row]])]])),
      )
      return backend
    })

    await renderPage()
    expect(await screen.findByRole("status")).toBeInTheDocument()
    expect(welcome()).not.toBeInTheDocument()
    answer()
    expect(
      await within(await findSidebar()).findByText("Master MIAGE"),
    ).toBeVisible()
    expect(welcome()).not.toBeInTheDocument()
  })

  const PROBLEMS = {
    blocked:
      "Ce navigateur bloque l’enregistrement. Vos modifications disparaîtront à la fermeture.",
    full: "Le stockage de ce navigateur est plein. Vos modifications disparaîtront à la fermeture.",
  }

  it("says once, on the first visit, that the browser blocks storage", async () => {
    await closeWorkspace()
    // jsdom has no IndexedDB.
    vi.spyOn(console, "error").mockReturnValue()
    await renderPage()
    expect(await screen.findByText(PROBLEMS.blocked)).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it.each(["blocked", "full"] as const)(
    "says above the timetable that the storage is %s, until it is closed",
    async (storage) => {
      await saveCalendar()
      server.use(
        http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
          HttpResponse.json(refreshAnswer([])),
        ),
      )
      await renderPage()
      await findSidebar()
      act(() => useWorkspaceStore.setState({ storage }))
      const banner = await screen.findByRole("alert")
      expect(banner).toHaveTextContent(PROBLEMS[storage])
      await userEvent.click(within(banner).getByRole("button"))
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    },
  )

  it("says each time that an edit was not saved", async () => {
    await renderWithProvidersAsync(
      <>
        <CalendarWorkspacePage />
        <Toaster />
      </>,
      { route: "/app" },
    )
    await screen.findByRole("heading", { name: /Ajoutez votre emploi/i })
    act(() => useWorkspaceStore.setState({ failure: { reason: "full" } }))
    expect(
      await screen.findByText(
        "Le stockage de ce navigateur est plein. Votre modification n’a pas été enregistrée.",
      ),
    ).toBeVisible()
  })

  it("says that changes of the old version could not be brought in", async () => {
    await renderPage()
    await screen.findByRole("heading", { name: /Ajoutez votre emploi/i })
    act(() => useWorkspaceStore.setState({ importFailed: true }))
    const banner = await screen.findByRole("alert")
    expect(banner).toHaveTextContent(
      "Certains de vos changements récents ne sont pas encore affichés.",
    )
    expect(
      within(banner).getByRole("button", { name: "Recharger" }),
    ).toBeVisible()
  })

  it("offers to reload an outdated page, and never reloads by itself", async () => {
    await renderPage()
    await screen.findByRole("heading", { name: /Ajoutez votre emploi/i })
    act(() => useWorkspaceStore.setState({ outdated: true }))
    const banner = await screen.findByRole("alert")
    expect(banner).toHaveTextContent("Cette page n’est plus à jour.")
    expect(
      within(banner).getByRole("button", { name: "Recharger" }),
    ).toBeVisible()
  })
})
