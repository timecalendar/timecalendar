import { onlineManager } from "@tanstack/react-query"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { createTestQueryClient, renderWithProviders } from "@/test/render"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { calendarKeys } from "../../data/queries/calendars"
import { useWorkspaceStore } from "../../store/calendarStore"
import { EMPTY_WORKSPACE } from "../../store/workspaceReducers"
import { pointApiAtTestServer, TEST_API_URL } from "../../testing/serverFnStub"
import { CalendarList } from "./CalendarList"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const TOKEN = "token-one"

const addCalendar = (name = "L3 Info") =>
  useWorkspaceStore.getState().actions.addCalendar({ token: TOKEN, name })

const renderList = (queryClient = createTestQueryClient()) => {
  renderWithProviders(
    <CalendarList
      calendars={useWorkspaceStore.getState().calendars}
      onAdd={vi.fn()}
    />,
    { queryClient },
  )
  return { user: userEvent.setup(), queryClient }
}

const openRenameSheet = async (
  user: ReturnType<typeof userEvent.setup>,
  calendarName = "L3 Info",
) => {
  await user.click(
    screen.getByRole("button", { name: `Options de ${calendarName}` }),
  )
  await user.click(screen.getByRole("menuitem", { name: "Renommer" }))
  return screen.findByRole("textbox", { name: "Nom" })
}

beforeEach(() => {
  localStorage.clear()
  useWorkspaceStore.setState(EMPTY_WORKSPACE)
  pointApiAtTestServer()
  vi.restoreAllMocks()
})

afterEach(() => {
  onlineManager.setOnline(true)
})

describe("CalendarList — renaming", () => {
  it("refuses a blank or over-long name without calling the backend", async () => {
    const patchSpy = vi.fn()
    server.use(http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, patchSpy))
    const overlong = "a".repeat(CALENDAR_NAME_MAX_LENGTH + 5)
    addCalendar(overlong)
    const { user } = renderList()

    const field = await openRenameSheet(user, overlong)
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))
    expect(
      await screen.findByText(
        `${CALENDAR_NAME_MAX_LENGTH} caractères au maximum.`,
      ),
    ).toBeInTheDocument()

    await user.clear(field)
    await user.type(field, "   ")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))
    expect(
      await screen.findByText("Donnez un nom à ce calendrier."),
    ).toBeInTheDocument()

    expect(patchSpy).not.toHaveBeenCalled()
  })

  it("shows pending state while saving, then persists the server-normalized name, updates sync cache and shows a toast", async () => {
    const toastSpy = vi.spyOn(toast, "success")
    let requestBody: unknown = null
    let resolvePatch: () => void = () => {}
    const patchReady = new Promise<void>((resolve) => {
      resolvePatch = resolve
    })

    server.use(
      http.patch(
        `${TEST_API_URL}/v1/calendars/${TOKEN}`,
        async ({ request }) => {
          requestBody = await request.json()
          await patchReady
          return HttpResponse.json({
            id: "srv-1",
            token: TOKEN,
            name: "Master 1 · Serveur",
          })
        },
      ),
    )

    const calendar = addCalendar()
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(calendarKeys.sync([TOKEN]), {
      results: [
        {
          calendar: {
            id: "srv-1",
            token: TOKEN,
            name: "L3 Info",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [],
        },
      ],
      syncedAt: "2026-12-11T10:00:00.000Z",
    })
    const { user } = renderList(queryClient)

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "  Master 1  ")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled()
      expect(screen.getByRole("button", { name: "Annuler" })).toBeDisabled()
      expect(field).toBeDisabled()
    })
    expect(
      screen.queryByRole("button", { name: "Fermer" }),
    ).not.toBeInTheDocument()
    // Store is not updated before the server confirms.
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("L3 Info")

    resolvePatch()

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )
    expect(requestBody).toEqual({ name: "Master 1" })
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      id: calendar.id,
      name: "Master 1 · Serveur",
    })
    expect(toastSpy).toHaveBeenCalledWith(
      "Calendrier renommé en « Master 1 · Serveur »",
    )
    expect(
      queryClient.getQueryData<{
        results: Array<{ calendar: { name: string } }>
      }>(calendarKeys.sync([TOKEN]))?.results[0]?.calendar.name,
    ).toBe("Master 1 · Serveur")
  })
})

describe("CalendarList — rename errors", () => {
  it("keeps the sheet open with an inline alert on failure, leaves the store unchanged, and succeeds on retry", async () => {
    let attempts = 0
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () => {
        attempts += 1
        if (attempts === 1) {
          return HttpResponse.json({ message: "boom" }, { status: 500 })
        }
        return HttpResponse.json({
          id: "srv-1",
          token: TOKEN,
          name: "Master 1",
        })
      }),
    )

    const calendar = addCalendar()
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard.",
    )
    expect(
      screen.getByRole("dialog", { name: "Renommer le calendrier" }),
    ).toBeVisible()
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("L3 Info")
    expect(field).toHaveValue("Master 1")

    // Retry succeeds without re-typing.
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )
    expect(attempts).toBe(2)
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      id: calendar.id,
      name: "Master 1",
    })
  })

  it("clears a previous error when the sheet is cancelled and reopened", async () => {
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ message: "missing" }, { status: 404 }),
      ),
    )

    addCalendar()
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Calendrier introuvable.",
    )
    await user.click(screen.getByRole("button", { name: "Annuler" }))
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )

    await openRenameSheet(user)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("surfaces an inline error instead of trapping the user when saving offline", async () => {
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.error(),
      ),
    )

    addCalendar()
    onlineManager.setOnline(false)
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard.",
    )
    expect(screen.getByRole("button", { name: "Annuler" })).toBeEnabled()
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("L3 Info")
  })

  it("sends only one PATCH when two submit events fire back-to-back", async () => {
    let patchCount = 0
    let resolvePatch: () => void = () => {}
    const patchReady = new Promise<void>((resolve) => {
      resolvePatch = resolve
    })
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, async () => {
        patchCount += 1
        await patchReady
        return HttpResponse.json({
          id: "srv-1",
          token: TOKEN,
          name: "Master 1",
        })
      }),
    )

    addCalendar()
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")

    const form = field.closest("form")
    expect(form).not.toBeNull()
    fireEvent.submit(form!)
    fireEvent.submit(form!)

    await waitFor(() => expect(patchCount).toBe(1))
    resolvePatch()

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )
    expect(patchCount).toBe(1)
  })
})

describe("CalendarList: visibility and menu", () => {
  it("toggles a calendar's visibility", async () => {
    addCalendar()
    const { user } = renderList()

    await user.click(screen.getByRole("checkbox", { name: "Afficher L3 Info" }))

    expect(useWorkspaceStore.getState().calendars[0]?.visible).toBe(false)
  })

  it("does not expose a share link action in the calendar menu", async () => {
    addCalendar()
    const { user } = renderList()

    await user.click(screen.getByRole("button", { name: "Options de L3 Info" }))

    expect(
      screen.getByRole("menuitem", { name: "Renommer" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("menuitem", { name: "Supprimer" }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("menuitem", { name: /Copier le lien/i }),
    ).not.toBeInTheDocument()
  })
})
