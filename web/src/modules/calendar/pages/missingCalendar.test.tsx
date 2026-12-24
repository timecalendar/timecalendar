import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { renderWithProvidersAsync } from "@/test/render"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import { refreshAnswer } from "../testing/refreshAnswer"
import { pointApiAtTestServer, TEST_API_URL } from "../testing/serverFnStub"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import { CalendarWorkspacePage } from "./CalendarWorkspacePage"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const MISSING = "token-missing"
const OTHER = "token-other"
const ADDED_AGAIN = "token-again"
const NOTICE = "Ce calendrier n’est plus disponible"

const rawCalendar = (token: string, name: string) => ({
  calendar: { id: `srv-${token}`, token, name },
  events: [
    {
      uid: `${token}-new`,
      title: "Algorithmique",
      startsAt: "2026-12-14T08:30:00.000Z",
      endsAt: "2026-12-14T10:00:00.000Z",
    },
  ],
})

const state = () => useWorkspaceStore.getState()
const classesOf = (token: string) =>
  state().eventCache[token]?.events.map(({ uid }) => uid)
const panel = () =>
  screen.getByRole("complementary", { name: "Calendriers et navigation" })

/** The server knows every calendar but the missing one. */
const loseOne = () =>
  server.use(
    http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
      const { tokens } = (await request.json()) as { tokens: string[] }
      return HttpResponse.json(
        refreshAnswer(
          tokens
            .filter((token) => token !== MISSING)
            .map((token) => rawCalendar(token, `Nom ${token}`)),
          tokens.filter((token) => token === MISSING),
        ),
      )
    }),
  )

const openPage = async () => {
  await renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })
  return userEvent.setup()
}

beforeEach(async () => {
  await openTestWorkspace()
  pointApiAtTestServer()
  for (const token of [MISSING, OTHER])
    await workspaceActions.addCalendar(
      { token, name: `Nom ${token}` },
      {
        result: makeSynced(token, `Nom ${token}`, [
          makeEventData({ uid: `${token}-old` }),
        ]),
        syncedAt: "2026-12-01T10:00:00.000Z",
      },
    )
})

describe("a calendar that the server no longer has", () => {
  it("says so on that calendar only, and refreshes the other", async () => {
    loseOne()
    await openPage()

    expect(await within(panel()).findAllByText(NOTICE)).toHaveLength(1)
    expect(classesOf(OTHER)).toEqual([`${OTHER}-new`])
    expect(classesOf(MISSING)).toEqual([`${MISSING}-old`])
    expect(
      screen.getByRole("button", { name: `Ajouter à nouveau Nom ${MISSING}` }),
    ).toHaveAccessibleDescription(NOTICE)
    expect(
      screen.queryByRole("button", { name: `Supprimer Nom ${OTHER}` }),
    ).not.toBeInTheDocument()
  })

  it("is added again in its place, with a link", async () => {
    loseOne()
    const { id, color } = state().calendars[0]!
    const created = vi.fn()
    server.use(
      http.post(`${TEST_API_URL}/calendars`, async ({ request }) => {
        created(await request.json())
        return HttpResponse.json({ token: ADDED_AGAIN })
      }),
    )
    const user = await openPage()
    await user.click(
      await screen.findByRole("button", {
        name: `Ajouter à nouveau Nom ${MISSING}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: `Ajouter à nouveau « Nom ${MISSING} »`,
    })
    // The calendar already has its name and its color.
    expect(within(dialog).queryByText("Nom du calendrier")).toBeNull()
    expect(within(dialog).queryByRole("radio")).toBeNull()
    const link = within(dialog).getByRole("textbox", { name: /Lien iCal/ })
    expect(link).toHaveAttribute("aria-invalid", "false")
    await user.type(link, "https://ent.example.com/cal.ics")
    await user.click(
      within(dialog).getByRole("button", { name: "Importer le calendrier" }),
    )

    await waitFor(() => expect(state().calendars[0]?.token).toBe(ADDED_AGAIN))
    expect(created).toHaveBeenCalledWith(
      expect.objectContaining({ name: `Nom ${MISSING}` }),
    )
    expect(state().calendars).toHaveLength(2)
    expect(state().calendars[0]).toMatchObject({ id, color })
    expect(classesOf(ADDED_AGAIN)).toEqual([`${ADDED_AGAIN}-new`])
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it("is removed from this browser once the student confirms", async () => {
    loseOne()
    const user = await openPage()
    await user.click(
      await screen.findByRole("button", { name: `Supprimer Nom ${MISSING}` }),
    )
    const sheet = await screen.findByRole("dialog")
    await user.click(within(sheet).getByRole("button", { name: /Supprimer/ }))

    await waitFor(() =>
      expect(state().calendars.map(({ token }) => token)).toEqual([OTHER]),
    )
    expect(classesOf(MISSING)).toBeUndefined()
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
  })
})
